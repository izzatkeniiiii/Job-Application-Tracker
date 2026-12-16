"""Enums, tables and request/response schemas. All input validation lives here."""

import re
from datetime import UTC, date, datetime
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import (
    AfterValidator,
    AwareDatetime,
    BeforeValidator,
    NaiveDatetime,
    StringConstraints,
)
from sqlmodel import Field, Relationship, SQLModel


class Status(StrEnum):
    wishlist = "wishlist"
    applied = "applied"
    interviewing = "interviewing"
    offer = "offer"
    rejected = "rejected"
    ghosted = "ghosted"


class InterviewKind(StrEnum):
    phone_screen = "phone_screen"
    technical = "technical"
    behavioral = "behavioral"
    onsite = "onsite"
    final = "final"
    other = "other"


class InterviewOutcome(StrEnum):
    pending = "pending"
    passed = "passed"
    failed = "failed"


# --- Tables -----------------------------------------------------------------
# SQLModel stores a `datetime` column as UTC and returns it with the UTC offset, although
# SQLite itself keeps none. A `NaiveDatetime` column is stored and returned untouched.


def utcnow() -> datetime:
    return datetime.now(UTC)


def _created_at():
    return Field(default_factory=utcnow)


def _updated_at(**field_args):
    # onupdate fires only when an UPDATE is emitted, which SQLAlchemy skips if nothing changed.
    return Field(default_factory=utcnow, sa_column_kwargs={"onupdate": utcnow}, **field_args)


def _application_fk(**field_args):
    return Field(foreign_key="application.id", ondelete="CASCADE", **field_args)


class ApplicationFields(SQLModel):
    """Columns that a response returns exactly as stored."""

    company: str
    role: str
    location: str | None = None
    job_url: str | None = None
    applied_date: date | None = None
    salary_range: str | None = None
    contact: str | None = None
    notes: str | None = None


class Application(ApplicationFields, table=True):
    id: int | None = Field(default=None, primary_key=True)
    # No default on purpose. services.set_status is the only writer, and the NOT NULL
    # column rejects a row that skipped it.
    status: Status = Field(index=True)
    created_at: datetime = _created_at()
    updated_at: datetime = _updated_at(index=True)

    # passive_deletes="all" leaves deletion of the children to ON DELETE CASCADE.
    status_events: list["StatusEvent"] = Relationship(
        sa_relationship_kwargs={
            "order_by": lambda: [StatusEvent.changed_at, StatusEvent.id],
            "passive_deletes": "all",
        }
    )
    interviews: list["Interview"] = Relationship(
        sa_relationship_kwargs={
            "order_by": lambda: [Interview.scheduled_at, Interview.id],
            "passive_deletes": "all",
        }
    )


class StatusEvent(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    application_id: int = _application_fk(index=True)
    from_status: Status | None = None
    to_status: Status
    changed_at: datetime = _created_at()


class Interview(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    application_id: int = _application_fk()
    # Wall-clock time as the user typed it: no time zone, never converted.
    scheduled_at: NaiveDatetime = Field(index=True)
    kind: InterviewKind
    interviewer: str | None = None
    notes: str | None = None
    outcome: InterviewOutcome = InterviewOutcome.pending
    created_at: datetime = _created_at()
    updated_at: datetime = _updated_at()


# --- Request schemas --------------------------------------------------------


def _strip_or_none(value: str | None) -> str | None:
    return (value.strip() or None) if value is not None else None


def _require_http(value: str | None) -> str | None:
    if value is not None and not re.match(r"https?://[^\s/]", value, re.IGNORECASE):
        raise ValueError("must start with http:// or https://")
    return value


RequiredName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
]
OptionalText = Annotated[str | None, AfterValidator(_strip_or_none)]
JobUrl = Annotated[OptionalText, AfterValidator(_require_http)]


def _require_time(value: object) -> object:
    # Pydantic would read a bare date as midnight, which nobody typed.
    if isinstance(value, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise ValueError("needs a date and a time")
    return value


def _to_the_minute(value: datetime) -> datetime:
    # The form has no seconds field, so a stored time must come back unchanged from an edit.
    return value.replace(second=0, microsecond=0)


# Wall-clock time as typed. NaiveDatetime rejects a UTC offset instead of converting it.
ScheduledAt = Annotated[
    NaiveDatetime, BeforeValidator(_require_time), AfterValidator(_to_the_minute)
]


class ApplicationCreate(SQLModel):
    company: RequiredName
    role: RequiredName
    location: OptionalText = None
    job_url: JobUrl = None
    status: Status = Status.wishlist
    applied_date: date | None = None
    salary_range: OptionalText = None
    contact: OptionalText = None
    notes: OptionalText = None


class ApplicationUpdate(ApplicationCreate):
    """Same rules as create. Only the fields the client sent are applied.

    company, role and status can be left out but cannot be null: their types do not allow
    None, and pydantic does not validate the None default.
    """

    company: RequiredName = None
    role: RequiredName = None
    status: Status = None


class InterviewCreate(SQLModel):
    scheduled_at: ScheduledAt
    kind: InterviewKind
    interviewer: OptionalText = None
    notes: OptionalText = None
    outcome: InterviewOutcome = InterviewOutcome.pending


class InterviewUpdate(InterviewCreate):
    """Same rules as create. Only the fields the client sent are applied.

    As with ApplicationUpdate, scheduled_at, kind and outcome can be left out but not nulled.
    """

    scheduled_at: ScheduledAt = None
    kind: InterviewKind = None
    outcome: InterviewOutcome = None


UpcomingDays = Annotated[int, Field(ge=1, le=365)]


class ApplicationQuery(SQLModel):
    status: list[Status] = []
    q: Annotated[str, StringConstraints(strip_whitespace=True)] = ""
    sort: Literal["applied_date", "updated_at", "company"] = "updated_at"
    order: Literal["asc", "desc"] = "desc"


# Upper bound is SQLite's largest integer. A bigger id would crash the query.
RecordId = Annotated[int, Field(ge=1, le=2**63 - 1)]


# --- Response schemas -------------------------------------------------------


class ApplicationRead(ApplicationFields):
    id: int
    status: Status
    created_at: AwareDatetime
    updated_at: AwareDatetime


class StatusEventRead(SQLModel):
    id: int
    from_status: Status | None
    to_status: Status
    changed_at: AwareDatetime


class InterviewRead(SQLModel):
    id: int
    application_id: int
    scheduled_at: NaiveDatetime
    kind: InterviewKind
    interviewer: str | None
    notes: str | None
    outcome: InterviewOutcome
    created_at: AwareDatetime
    updated_at: AwareDatetime


class UpcomingInterviewRead(InterviewRead):
    company: str
    role: str


class ApplicationDetail(ApplicationRead):
    status_events: list[StatusEventRead]
    interviews: list[InterviewRead]


class RejectedRow(SQLModel):
    # The row as a spreadsheet numbers it, so the header is row 1.
    row: int
    reason: str


class ImportReport(SQLModel):
    added: int
    skipped: int
    rejected: list[RejectedRow]


class Stats(SQLModel):
    total: int
    by_status: dict[Status, int]
