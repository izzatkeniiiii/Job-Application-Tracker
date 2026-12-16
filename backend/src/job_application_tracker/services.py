"""Application logic. No HTTP code."""

from datetime import date

from sqlmodel import Session, asc, col, desc, func, select

from job_application_tracker.models import (
    Application,
    ApplicationCreate,
    ApplicationQuery,
    ApplicationUpdate,
    Stats,
    Status,
    StatusEvent,
)


def set_status(session: Session, app: Application, new_status: Status) -> None:
    """The only writer of Application.status and StatusEvent. The caller commits.

    A new application has no status yet, so its first call records from_status=None.
    """
    old_status = app.status
    if new_status == old_status:
        return
    app.status = new_status
    app.status_events.append(StatusEvent(from_status=old_status, to_status=new_status))
    if new_status == Status.applied and app.applied_date is None:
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
