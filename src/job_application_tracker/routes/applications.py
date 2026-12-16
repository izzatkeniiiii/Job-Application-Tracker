"""Application CRUD and stats."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response

from job_application_tracker import services
from job_application_tracker.db import SessionDep
from job_application_tracker.models import (
    Application,
    ApplicationCreate,
    ApplicationDetail,
    ApplicationQuery,
    ApplicationRead,
    ApplicationUpdate,
    RecordId,
    Stats,
)

router = APIRouter(prefix="/api")


def _existing_application(application_id: RecordId, session: SessionDep) -> Application:
    application = session.get(Application, application_id)
    if application is None:
        raise HTTPException(404, "Application not found")
    return application


ExistingApplication = Annotated[Application, Depends(_existing_application)]


@router.get("/applications", response_model=list[ApplicationRead])
def list_applications(session: SessionDep, query: Annotated[ApplicationQuery, Query()]):
    return services.list_applications(session, query)


@router.post("/applications", status_code=201, response_model=ApplicationRead)
def create_application(data: ApplicationCreate, session: SessionDep):
    return services.create_application(session, data)


@router.get("/applications/{application_id}", response_model=ApplicationDetail)
def get_application(application: ExistingApplication):
    return application


@router.patch("/applications/{application_id}", response_model=ApplicationRead)
def update_application(
    changes: ApplicationUpdate, application: ExistingApplication, session: SessionDep
):
    return services.update_application(session, application, changes)


@router.delete("/applications/{application_id}", status_code=204)
def delete_application(application: ExistingApplication, session: SessionDep) -> Response:
    session.delete(application)
    session.commit()
    return Response(status_code=204)


@router.get("/stats")
def get_stats(session: SessionDep) -> Stats:
    return services.get_stats(session)
