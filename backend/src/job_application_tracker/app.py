from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI

from job_application_tracker.db import DB_PATH, create_db_engine
from job_application_tracker.routes import applications, csv_io, interviews


def create_app(db_path: Path) -> FastAPI:
    """Build the API on the database at db_path. Nothing touches the disk until startup."""

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        app.state.engine = create_db_engine(db_path)
        yield
        app.state.engine.dispose()

    app = FastAPI(title="Job Application Tracker", lifespan=lifespan)
    app.include_router(applications.router)
    app.include_router(interviews.router)
    app.include_router(csv_io.router)

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    return app


app = create_app(DB_PATH)
