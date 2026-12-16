"""Application logic. No HTTP code."""

import codecs
import csv
import io
import re
from datetime import date, datetime, timedelta

from pydantic import ValidationError
from sqlmodel import Session, asc, col, desc, func, select

from job_application_tracker.models import (
    Application,
    ApplicationCreate,
    ApplicationQuery,
    ApplicationUpdate,
    ImportReport,
    Interview,
    InterviewCreate,
    InterviewUpdate,
    RejectedRow,
    Stats,
    Status,
    StatusEvent,
    UpcomingInterviewRead,
)


def set_status(
    session: Session, app: Application, new_status: Status, *, fill_applied_date: bool = True
) -> None:
    """The only writer of Application.status and StatusEvent. The caller commits.

    A new application has no status yet, so its first call records from_status=None.
    CSV import turns fill_applied_date off, so a date the file leaves blank stays blank.
    """
    old_status = app.status
    if new_status == old_status:
        return
    app.status = new_status
    app.status_events.append(StatusEvent(from_status=old_status, to_status=new_status))
    if fill_applied_date and new_status == Status.applied and app.applied_date is None:
        app.applied_date = date.today()
    session.add(app)


def create_application(session: Session, data: ApplicationCreate) -> Application:
    app = Application(**data.model_dump(exclude={"status"}))
    set_status(session, app, data.status)
    session.commit()
    session.refresh(app)
    return app


def update_application(
    session: Session, app: Application, changes: ApplicationUpdate
) -> Application:
    fields = changes.model_dump(exclude_unset=True)
    new_status = fields.pop("status", None)
    app.sqlmodel_update(fields)
    # After the other fields, so an applied_date sent with the move wins over today's date.
    if new_status is not None:
        set_status(session, app, new_status)
    session.commit()
    session.refresh(app)
    return app


_SORT_COLUMNS = {
    "applied_date": col(Application.applied_date),
    "updated_at": col(Application.updated_at),
    "company": func.casefold(Application.company),
}
_DIRECTIONS = {"asc": asc, "desc": desc}


def list_applications(session: Session, query: ApplicationQuery) -> list[Application]:
    statement = select(Application)
    if query.status:
        statement = statement.where(col(Application.status).in_(query.status))
    if query.q:
        # instr, not LIKE, so that % and _ are ordinary characters.
        needle = query.q.casefold()
        statement = statement.where(
            (func.instr(func.casefold(Application.company), needle) > 0)
            | (func.instr(func.casefold(Application.role), needle) > 0)
        )
    direction = _DIRECTIONS[query.order]
    statement = statement.order_by(
        direction(_SORT_COLUMNS[query.sort]).nulls_last(),
        direction(col(Application.id)),
    )
    return list(session.exec(statement))


def get_stats(session: Session) -> Stats:
    rows = session.exec(select(Application.status, func.count()).group_by(Application.status))
    counts = dict(rows.all())
    by_status = {status: counts.get(status, 0) for status in Status}
    return Stats(total=sum(by_status.values()), by_status=by_status)


def add_interview(session: Session, app: Application, data: InterviewCreate) -> Interview:
    """Leaves the application's status alone. Only the user moves it."""
    interview = Interview(**data.model_dump(), application_id=app.id)
    session.add(interview)
    session.commit()
    session.refresh(interview)
    return interview


def update_interview(session: Session, interview: Interview, changes: InterviewUpdate) -> Interview:
    interview.sqlmodel_update(changes.model_dump(exclude_unset=True))
    session.commit()
    session.refresh(interview)
    return interview


def upcoming_interviews(session: Session, now: datetime, days: int) -> list[UpcomingInterviewRead]:
    """Interviews from now through now + days, soonest first, whatever their outcome.

    now is wall-clock time without a zone, like Interview.scheduled_at.
    """
    statement = (
        select(Interview, Application.company, Application.role)
        .join(Application)
        .where(col(Interview.scheduled_at).between(now, now + timedelta(days=days)))
        .order_by(col(Interview.scheduled_at), col(Interview.id))
    )
    return [
        UpcomingInterviewRead(**interview.model_dump(), company=company, role=role)
        for interview, company, role in session.exec(statement)
    ]


# --- CSV --------------------------------------------------------------------

CSV_COLUMNS = tuple(ApplicationCreate.model_fields)
_REQUIRED_COLUMNS = [
    name for name, field in ApplicationCreate.model_fields.items() if field.is_required()
]

MAX_CSV_BYTES = 10 * 1024 * 1024
# A note may be longer than the csv module's 128 KiB limit, and no cell can exceed the file.
csv.field_size_limit(MAX_CSV_BYTES)

# A spreadsheet runs a cell that starts like this as a formula. Export puts an apostrophe in front
# and import takes exactly one off. A value that already looks escaped is escaped again, so every
# value survives the round trip.
_FORMULA = re.compile(r"'*[=+\-@\t\r]")
_ISO_DATE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")
_DATE_REASON = "applied_date must be a real date written YYYY-MM-DD"


class CsvFileError(ValueError):
    """The file cannot be read as a whole, so nothing in it is imported."""


def _escape(value: str) -> str:
    return f"'{value}" if _FORMULA.match(value) else value


def _unescape(value: str) -> str:
    return value[1:] if value.startswith("'") and _FORMULA.match(value) else value


def export_csv(session: Session) -> bytes:
    """Every application, oldest first. The byte order mark makes Excel read it as UTF-8."""
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(CSV_COLUMNS)
    for app in session.exec(select(Application).order_by(col(Application.id))):
        values = (getattr(app, name) for name in CSV_COLUMNS)
        writer.writerow("" if value is None else _escape(str(value)) for value in values)
    return buffer.getvalue().encode("utf-8-sig")


def _decode(data: bytes) -> str:
    if len(data) > MAX_CSV_BYTES:
        raise CsvFileError(f"The file is larger than {MAX_CSV_BYTES // (1024 * 1024)} MB")
    # Excel workbooks and UTF-16 text both contain NUL bytes.
    if b"\0" in data:
        raise CsvFileError("This is not a CSV file. Save it as CSV UTF-8 and try again")
    # Excel's plain "CSV" on Windows is cp1252. A byte order mark rules that out.
    encodings = ["utf-8-sig"] if data.startswith(codecs.BOM_UTF8) else ["utf-8", "cp1252"]
    for encoding in encodings:
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            pass
    raise CsvFileError("Could not read the text in this file. Save it as CSV UTF-8 and try again")


def _read_records(text: str) -> list[list[str]]:
    records: list[list[str]] = []
    try:
        # strict: without it, an unclosed quote silently swallows the rest of the file.
        for record in csv.reader(io.StringIO(text, newline=""), strict=True):
            records.append(record)
    except csv.Error as error:
        raise CsvFileError(
            f"Row {len(records) + 1} has broken quoting, such as a quote mark that is never closed"
        ) from error
    return records


def _read_header(record: list[str]) -> list[str]:
    header = [cell.strip().lower() for cell in record]
    missing = [name for name in _REQUIRED_COLUMNS if name not in header]
    if missing:
        raise CsvFileError(
            f"The first row has no {' or '.join(missing)} column. "
            "It must name the columns, separated by commas"
        )
    repeated = [name for name in CSV_COLUMNS if header.count(name) > 1]
    if repeated:
        raise CsvFileError(f"The first row names the {repeated[0]} column twice")
    return header


def _reason(column: str, error_type: str, message: str) -> str:
    if column == "applied_date":
        return _DATE_REASON
    if error_type == "missing":
        return f"{column} is required"
    if error_type == "string_too_long":
        return f"{column} must be 200 characters or fewer"
    if error_type == "enum":
        return f"{column} must be one of {', '.join(Status)}"
    return f"{column} {message.removeprefix('Value error, ')}"


def _parse_row(cells: dict[str, str]) -> ApplicationCreate:
    """Validate one row's non-blank cells. The ValueError names everything wrong with it."""
    if "status" in cells:
        cells["status"] = cells["status"].strip().lower()
    problems: dict[str, str] = {}
    # Pydantic alone would also take a timestamp or a date with a midnight time.
    if "applied_date" in cells:
        cells["applied_date"] = cells["applied_date"].strip()
        if not _ISO_DATE.fullmatch(cells["applied_date"]):
            problems["applied_date"] = _DATE_REASON
    try:
        data = ApplicationCreate.model_validate(cells)
    except ValidationError as error:
        for item in error.errors():
            column = str(item["loc"][0])
            problems[column] = _reason(column, item["type"], item["msg"])
    if problems:
        raise ValueError("; ".join(problems[name] for name in CSV_COLUMNS if name in problems))
    return data


def _duplicate_key(company: str, role: str, applied_date: date | None):
    return company.casefold(), role.casefold(), applied_date


def import_csv(session: Session, data: bytes) -> ImportReport:
    """Add the file's good rows in one commit, skipping duplicates and listing bad rows.

    Raises CsvFileError, having added nothing, if the file cannot be read as a whole.
    """
    text = _decode(data)
    if not text.strip():
        raise CsvFileError("The file is empty")
    records = _read_records(text)
    header = _read_header(records[0])

    existing = select(Application.company, Application.role, Application.applied_date)
    seen = {_duplicate_key(*row) for row in session.exec(existing)}
    report = ImportReport(added=0, skipped=0, rejected=[])
    for number, record in enumerate(records[1:], start=2):
        if not any(cell.strip() for cell in record):
            continue
        cells = {
            name: _unescape(cell)
            # A short row leaves columns out, and extra cells have no column.
            for name, cell in zip(header, record, strict=False)
            if name in CSV_COLUMNS and cell.strip()
        }
        try:
            row = _parse_row(cells)
        except ValueError as error:
            report.rejected.append(RejectedRow(row=number, reason=str(error)))
            continue
        key = _duplicate_key(row.company, row.role, row.applied_date)
        if key in seen:
            report.skipped += 1
            continue
        seen.add(key)
        app = Application(**row.model_dump(exclude={"status"}))
        set_status(session, app, row.status, fill_applied_date=False)
        report.added += 1
    session.commit()
    return report
