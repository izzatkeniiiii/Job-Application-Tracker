from datetime import datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func
from sqlmodel import select

from job_application_tracker.app import create_app
from job_application_tracker.db import DB_PATH
from job_application_tracker.models import Application, Interview, InterviewKind, StatusEvent

FULL = {
    "company": "Acme",
    "role": "Engineer",
    "location": "Kuala Lumpur",
    "job_url": "https://example.com/jobs/1",
    "status": "interviewing",
    "applied_date": "2026-03-01",
    "salary_range": "80-95k",
    "contact": "Sam",
    "notes": "Line one\nLine two",
}


def error_fields(response):
    assert response.status_code == 422, response.text
    # loc is ("body" | "query" | "path", field name, ...).
    return {error["loc"][1] for error in response.json()["detail"]}


def companies(client, **params):
    response = client.get("/api/applications", params=params)
    assert response.status_code == 200, response.text
    return [application["company"] for application in response.json()]


# --- Create, read, update, delete -------------------------------------------


def test_create_returns_every_field_and_get_reads_it_back(client, create):
    created = create(**FULL)

    assert {key: created[key] for key in FULL} == FULL
    detail = client.get(f"/api/applications/{created['id']}").json()
    assert {key: detail[key] for key in FULL} == FULL
    assert detail["interviews"] == []


def test_create_with_only_required_fields_defaults_to_wishlist(create):
    created = create()

    assert created["status"] == "wishlist"
    assert created["applied_date"] is None
    assert created["location"] is None


def test_strings_are_trimmed_and_blank_optional_strings_become_null(create):
    created = create(
        company="  Acme ",
        role="\tEngineer\n",
        location="  Penang  ",
        job_url="  https://example.com  ",
        salary_range="   ",
        contact="",
        notes=" \n ",
    )

    assert created["company"] == "Acme"
    assert created["role"] == "Engineer"
    assert created["location"] == "Penang"
    assert created["job_url"] == "https://example.com"
    assert created["salary_range"] is None
    assert created["contact"] is None
    assert created["notes"] is None


def test_blank_job_url_is_null_not_an_error(create):
    assert create(job_url="   ")["job_url"] is None


@pytest.mark.parametrize("field", ["company", "role"])
@pytest.mark.parametrize("value", ["", "   ", None, "x" * 201])
def test_create_rejects_a_bad_name(client, field, value):
    body = {"company": "Acme", "role": "Engineer", field: value}

    assert error_fields(client.post("/api/applications", json=body)) == {field}


@pytest.mark.parametrize("field", ["company", "role"])
def test_create_rejects_a_missing_name(client, field):
    body = {"company": "Acme", "role": "Engineer"}
    del body[field]

    assert error_fields(client.post("/api/applications", json=body)) == {field}


def test_name_length_is_measured_after_trimming(create):
    assert create(company=f"  {'x' * 200}  ")["company"] == "x" * 200


@pytest.mark.parametrize(
    "url", ["example.com", "ftp://example.com", "javascript:alert(1)", "http://", "https:// x"]
)
def test_create_rejects_a_bad_url(client, url):
    body = {"company": "Acme", "role": "Engineer", "job_url": url}

    assert error_fields(client.post("/api/applications", json=body)) == {"job_url"}
    assert client.get("/api/applications").json() == []


@pytest.mark.parametrize("url", ["http://example.com", "HTTPS://Example.com/a?b=1&c=%20"])
def test_url_is_stored_as_typed(create, url):
    assert create(job_url=url)["job_url"] == url


def test_create_rejects_an_unknown_status(client):
    body = {"company": "Acme", "role": "Engineer", "status": "hired"}

    assert error_fields(client.post("/api/applications", json=body)) == {"status"}


def test_patch_changes_only_the_fields_sent(client, create):
    created = create(**FULL)

    response = client.patch(f"/api/applications/{created['id']}", json={"location": "Remote"})

    assert response.status_code == 200
    updated = response.json()
    assert updated == {**created, "location": "Remote", "updated_at": updated["updated_at"]}


def test_patch_can_clear_optional_fields(client, create):
    created = create(**FULL)

    updated = client.patch(
        f"/api/applications/{created['id']}",
        json={"location": None, "job_url": "", "applied_date": None, "notes": "  "},
    ).json()

    assert updated["location"] is None
    assert updated["job_url"] is None
    assert updated["applied_date"] is None
    assert updated["notes"] is None
    assert updated["contact"] == "Sam"


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("company", None),
        ("role", None),
        ("status", None),
        ("company", "  "),
        ("role", "x" * 201),
        ("status", "hired"),
        ("job_url", "example.com"),
        ("applied_date", "tomorrow"),
    ],
)
def test_patch_rejects_bad_values_and_changes_nothing(client, create, field, value):
    created = create(**FULL)
    url = f"/api/applications/{created['id']}"

    assert error_fields(client.patch(url, json={"contact": "Lee", field: value})) == {field}
    after = client.get(url).json()
    assert {key: after[key] for key in created} == created


def test_delete_removes_the_application(client, create):
    created = create()
    url = f"/api/applications/{created['id']}"

    response = client.delete(url)

    assert response.status_code == 204
    assert response.content == b""
    assert client.get(url).status_code == 404
    assert client.get("/api/applications").json() == []


@pytest.mark.parametrize("method", ["get", "patch", "delete"])
def test_unknown_id_is_404(client, method):
    kwargs = {"json": {"notes": "x"}} if method == "patch" else {}

    response = client.request(method, "/api/applications/9999", **kwargs)

    assert response.status_code == 404
    assert response.json() == {"detail": "Application not found"}


@pytest.mark.parametrize("bad_id", ["abc", "0", "99999999999999999999"])
def test_impossible_id_is_422(client, bad_id):
    assert error_fields(client.get(f"/api/applications/{bad_id}")) == {"application_id"}


def test_delete_cascades_to_status_events_and_interviews(client, create, session):
    doomed = create(status="applied")["id"]
    kept = create()["id"]
    for application_id in (doomed, kept):
        session.add(
            Interview(
                application_id=application_id,
                scheduled_at=datetime(2027, 1, 5, 14, 30),
                kind=InterviewKind.technical,
            )
        )
    session.commit()

    assert client.delete(f"/api/applications/{doomed}").status_code == 204

    def owners(table):
        return session.exec(select(table.application_id)).all()

    assert owners(StatusEvent) == [kept]
    assert owners(Interview) == [kept]
    assert session.exec(select(func.count()).select_from(Application)).one() == 1


def test_detail_includes_interviews_soonest_first_with_wall_clock_times(client, create, session):
    application_id = create()["id"]
    for scheduled_at in (datetime(2027, 2, 1, 9, 0), datetime(2027, 1, 5, 14, 30)):
        session.add(
            Interview(
                application_id=application_id,
                scheduled_at=scheduled_at,
                kind=InterviewKind.phone_screen,
            )
        )
    session.commit()

    interviews = client.get(f"/api/applications/{application_id}").json()["interviews"]

    # No offset: 14:30 is 14:30 on the user's clock.
    assert [i["scheduled_at"] for i in interviews] == [
        "2027-01-05T14:30:00",
        "2027-02-01T09:00:00",
    ]
    assert interviews[0]["outcome"] == "pending"
    assert interviews[0]["kind"] == "phone_screen"
    assert_utc(interviews[0]["created_at"])
    assert_utc(interviews[0]["updated_at"])


# --- Timestamps -------------------------------------------------------------


def assert_utc(value):
    parsed = datetime.fromisoformat(value)
    assert parsed.utcoffset() == timedelta(0), value


def test_every_response_carries_the_utc_offset(client, create):
    created = create()
    url = f"/api/applications/{created['id']}"

    detail = client.get(url).json()
    patched = client.patch(url, json={"notes": "x"}).json()
    listed = client.get("/api/applications").json()[0]

    for body in (created, detail, patched, listed):
        assert_utc(body["created_at"])
        assert_utc(body["updated_at"])
    assert_utc(detail["status_events"][0]["changed_at"])
    assert detail["created_at"] == created["created_at"]


def age(session, application_id):
    """Backdate updated_at, so a change is visible whatever the clock resolution."""
    application = session.get(Application, application_id)
    application.updated_at = datetime.fromisoformat("2020-01-01T00:00:00+00:00")
    session.commit()


@pytest.mark.parametrize(
    "changes", [{"notes": "new"}, {"status": "offer"}, {"applied_date": "2026-01-01"}]
)
def test_a_real_change_moves_updated_at(client, create, session, changes):
    created = create()
    age(session, created["id"])

    updated = client.patch(f"/api/applications/{created['id']}", json=changes).json()

    assert updated["updated_at"] > created["updated_at"]
    assert updated["created_at"] == created["created_at"]


@pytest.mark.parametrize("changes", [{}, FULL, {"company": "  Acme  ", "status": "interviewing"}])
def test_a_patch_that_changes_nothing_keeps_updated_at(client, create, session, changes):
    created = create(**FULL)
    age(session, created["id"])

    updated = client.patch(f"/api/applications/{created['id']}", json=changes).json()

    assert updated["updated_at"] == "2020-01-01T00:00:00Z"


# --- List: filter, search, sort ---------------------------------------------


def test_status_filter_takes_one_or_more_statuses(client, create):
    create(company="Wish")
    create(company="Offer", status="offer")
    create(company="Ghost", status="ghosted")

    assert companies(client, status="offer") == ["Offer"]
    assert sorted(companies(client, status=["offer", "ghosted"])) == ["Ghost", "Offer"]
    assert companies(client, status="rejected") == []


def test_search_matches_company_or_role_ignoring_case(client, create):
    create(company="Globex", role="Designer")
    create(company="Initech", role="Data Engineer")
    create(company="Umbrella", role="Chemist", notes="globex data")

    assert companies(client, q="LOBE") == ["Globex"]
    assert companies(client, q="data eng") == ["Initech"]
    assert companies(client, q="  globex  ") == ["Globex"]
    assert len(companies(client, q="   ")) == 3
    assert companies(client, q="nobody") == []


@pytest.mark.parametrize(("term", "match"), [("%", "100% Remote"), ("_", "snake_case")])
def test_search_treats_like_wildcards_literally(client, create, term, match):
    create(company="100% Remote")
    create(company="snake_case")
    create(company="Plain")

    assert companies(client, q=term) == [match]


@pytest.mark.parametrize("term", ["émile", "ÉMILE", "strasse", "ΑΘΉΝΑ"])
def test_search_ignores_case_beyond_ascii(client, create, term):
    create(company="Émile Straße Αθήνα")

    assert companies(client, q=term) == ["Émile Straße Αθήνα"]


def test_search_and_status_filter_combine(client, create):
    create(company="Acme One")
    create(company="Acme Two", status="offer")
    create(company="Other", status="offer")

    assert companies(client, q="acme", status="offer") == ["Acme Two"]


def test_default_sort_is_last_updated_first(client, create, session):
    create(company="First")
    second = create(company="Second")
    age(session, second["id"])

    assert companies(client) == ["First", "Second"]
    assert companies(client, sort="updated_at", order="asc") == ["Second", "First"]

    client.patch(f"/api/applications/{second['id']}", json={"notes": "bump"})
    assert companies(client) == ["Second", "First"]


@pytest.mark.parametrize(
    ("order", "expected"),
    [
        ("asc", ["Early", "Tie A", "Tie B", "Late", "None A", "None B"]),
        ("desc", ["Late", "Tie B", "Tie A", "Early", "None B", "None A"]),
    ],
)
def test_sort_by_applied_date_puts_nulls_last_and_breaks_ties_by_id(
    client, create, order, expected
):
    create(company="None A")
    create(company="Late", applied_date="2026-05-01")
    create(company="Tie A", applied_date="2026-03-01")
    create(company="Early", applied_date="2026-01-01")
    create(company="Tie B", applied_date="2026-03-01")
    create(company="None B")

    assert companies(client, sort="applied_date", order=order) == expected


def test_sort_by_company_ignores_case(client, create):
    for name in ("beta", "Éclair", "éa", "Alpha", "CHARLIE"):
        create(company=name)

    ascending = ["Alpha", "beta", "CHARLIE", "éa", "Éclair"]
    assert companies(client, sort="company", order="asc") == ascending
    assert companies(client, sort="company", order="desc") == ascending[::-1]


@pytest.mark.parametrize(
    ("param", "value"), [("status", "hired"), ("sort", "salary_range"), ("order", "up")]
)
def test_bad_list_parameter_is_422(client, param, value):
    assert error_fields(client.get("/api/applications", params={param: value})) == {param}


# --- Stats ------------------------------------------------------------------


def test_stats_lists_every_status_even_at_zero(client):
    assert client.get("/api/stats").json() == {
        "total": 0,
        "by_status": {
            "wishlist": 0,
            "applied": 0,
            "interviewing": 0,
            "offer": 0,
            "rejected": 0,
            "ghosted": 0,
        },
    }


def test_stats_counts_per_status(client, create):
    create()
    create(status="applied")
    create(status="applied")

    stats = client.get("/api/stats").json()

    assert stats["total"] == 3
    assert stats["by_status"]["wishlist"] == 1
    assert stats["by_status"]["applied"] == 2
    assert stats["by_status"]["offer"] == 0


# --- Storage ----------------------------------------------------------------


def test_data_survives_a_restart(db_path):
    with TestClient(create_app(db_path)) as client:
        created = client.post("/api/applications", json={"company": "Acme", "role": "Dev"}).json()

    with TestClient(create_app(db_path)) as client:
        assert client.get(f"/api/applications/{created['id']}").json()["company"] == "Acme"


def test_database_lives_in_the_backend_folder_whatever_the_working_directory():
    backend_dir = Path(__file__).resolve().parents[1]

    assert DB_PATH == backend_dir / "data" / "tracker.db"
