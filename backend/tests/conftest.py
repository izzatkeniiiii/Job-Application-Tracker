import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from job_application_tracker.app import create_app


@pytest.fixture
def db_path(tmp_path):
    # The folder does not exist yet, so every test also covers creating it.
    return tmp_path / "data" / "tracker.db"


@pytest.fixture
def app(db_path):
    return create_app(db_path)


@pytest.fixture
def client(app):
    with TestClient(app) as client:
        yield client


@pytest.fixture
def session(app, client):
    """Direct access to the test database, for rows the API cannot create yet."""
    with Session(app.state.engine) as session:
        yield session


@pytest.fixture
def create(client):
    def create(**fields):
        response = client.post(
            "/api/applications", json={"company": "Acme", "role": "Engineer", **fields}
        )
        assert response.status_code == 201, response.text
        return response.json()

    return create
