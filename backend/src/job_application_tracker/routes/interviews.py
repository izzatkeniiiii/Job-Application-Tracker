"""Interviews of an application, and the upcoming ones across all of them."""

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response

from job_application_tracker import services
from job_application_tracker.db import SessionDep
from job_application_tracker.models import (
    Interview,
    InterviewCreate,
    InterviewRead,
    InterviewUpdate,
    RecordId,
    UpcomingDays,
    UpcomingInterviewRead,
)
from job_application_tracker.routes.applications import ExistingApplication

router = APIRouter(prefix="/api")


def local_now() -> datetime:
    """The server's clock, without a zone like scheduled_at. Tests override this dependency."""
    return datetime.now()


def _existing_interview(interview_id: RecordId, session: SessionDep) -> Interview:
    interview = session.get(Interview, interview_id)
    if interview is None:
        raise HTTPException(404, "Interview not found")
    return interview


ExistingInterview = Annotated[Interview, Depends(_existing_interview)]


@router.post(
    "/applications/{application_id}/interviews", status_code=201, response_model=InterviewRead
)
def add_interview(data: InterviewCreate, application: ExistingApplication, session: SessionDep):
    return services.add_interview(session, application, data)


@router.get("/interviews/upcoming", response_model=list[UpcomingInterviewRead])
def upcoming_interviews(
    session: SessionDep, now: Annotated[datetime, Depends(local_now)], days: UpcomingDays = 14
):
    return services.upcoming_interviews(session, now, days)


@router.patch("/interviews/{interview_id}", response_model=InterviewRead)
def update_interview(changes: InterviewUpdate, interview: ExistingInterview, session: SessionDep):
    return services.update_interview(session, interview, changes)


@router.delete("/interviews/{interview_id}", status_code=204)
def delete_interview(interview: ExistingInterview, session: SessionDep) -> Response:
    session.delete(interview)
    session.commit()
    return Response(status_code=204)
