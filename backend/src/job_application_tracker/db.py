"""Engine and session."""

from collections.abc import Iterator
from pathlib import Path
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy import URL, Engine, event
from sqlmodel import Session, SQLModel, create_engine

from job_application_tracker import models  # noqa: F401  (registers the tables)

# Relative to the backend folder, so the working directory the server starts in does not matter.
DB_PATH = Path(__file__).resolve().parents[2] / "data" / "tracker.db"


def _configure_connection(dbapi_connection, _record) -> None:
    dbapi_connection.execute("PRAGMA foreign_keys=ON")
    # SQLite's own lower() and LIKE fold ASCII only.
    dbapi_connection.create_function("casefold", 1, str.casefold, deterministic=True)


def create_db_engine(path: Path) -> Engine:
    """Open the database at path, creating the folder and any missing tables."""
    path.parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(
        URL.create("sqlite", database=str(path)), connect_args={"check_same_thread": False}
    )
    event.listen(engine, "connect", _configure_connection)
    SQLModel.metadata.create_all(engine)
    return engine


def get_session(request: Request) -> Iterator[Session]:
    with Session(request.app.state.engine) as session:
        yield session


SessionDep = Annotated[Session, Depends(get_session)]
