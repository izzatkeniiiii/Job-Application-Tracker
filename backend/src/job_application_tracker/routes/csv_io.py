"""CSV import and export."""

from datetime import date
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, Header, HTTPException, Response, UploadFile

from job_application_tracker import services
from job_application_tracker.db import SessionDep
from job_application_tracker.models import ImportReport

router = APIRouter(prefix="/api")

_LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


def _from_this_machine(origin: Annotated[str | None, Header()] = None) -> None:
    """Refuse an upload sent by a page on another site.

    Any site can post a file form here without the browser asking first. The other writes send
    JSON or use PATCH or DELETE, which the browser blocks. Tools like curl send no Origin.
    """
    if origin is not None and urlsplit(origin).hostname not in _LOCAL_HOSTS:
        raise HTTPException(403, "Import is only allowed from this app")


@router.get("/export.csv")
def export_csv(session: SessionDep) -> Response:
    filename = f"job-applications-{date.today().isoformat()}.csv"
    return Response(
        services.export_csv(session),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/import", dependencies=[Depends(_from_this_machine)])
def import_csv(file: UploadFile, session: SessionDep) -> ImportReport:
    try:
        # One byte over the limit is enough for the service to see the file is too large.
        return services.import_csv(session, file.file.read(services.MAX_CSV_BYTES + 1))
    except services.CsvFileError as error:
        raise HTTPException(422, str(error)) from error
