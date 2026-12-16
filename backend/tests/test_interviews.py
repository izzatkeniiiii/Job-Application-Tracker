from datetime import datetime, timedelta

import pytest
from test_applications import assert_utc, error_fields

from job_application_tracker.routes.interviews import local_now

NOW = datetime(2027, 1, 10, 12, 0)

WHEN = "2027-01-12T14:30:00"


@pytest.fixture
def add(client, create):
    """Adds an interview, to a new application unless one is named."""

    def add(application_id=None, **fields):
        application_id = application_id or create()["id"]
        response = client.post(
            f"/api/applications/{application_id}/interviews",
            json={"scheduled_at": WHEN, "kind": "technical", **fields},
        )
        assert response.status_code == 201, response.text
        return response.json()

    return add


@pytest.fixture
def frozen_now(app):
    app.dependency_overrides[local_now] = lambda: NOW


def interviews_of(client, application_id):
    return client.get(f"/api/applications/{application_id}").json()["interviews"]


def upcoming(client, **params):
    response = client.get("/api/interviews/upcoming", params=params)
    assert response.status_code == 200, response.text
    return response.json()


# --- Create, update, delete -------------------------------------------------


def test_create_returns_every_field_and_the_detail_shows_it(client, create, add):
    application_id = create()["id"]

    created = add(application_id, interviewer="Dana", notes="Line one\nLine two", outcome="passed")

    assert created == {
        "id": created["id"],
        "application_id": application_id,
        "scheduled_at": WHEN,
        "kind": "technical",
        "interviewer": "Dana",
        "notes": "Line one\nLine two",
        "outcome": "passed",
        "created_at": created["created_at"],
        "updated_at": created["updated_at"],
    }
    assert_utc(created["created_at"])
    assert interviews_of(client, application_id) == [created]


def test_create_defaults_to_pending_and_blank_text_is_null(add):
    created = add(interviewer="   ", notes="")

    assert created["outcome"] == "pending"
    assert created["interviewer"] is None
    assert created["notes"] is None


def test_detail_lists_several_interviews_soonest_first(client, create, add):
    application_id = create()["id"]
    for scheduled_at in ("2027-03-01T09:00", "2027-01-05T14:30", "2027-02-01T11:00"):
        add(application_id, scheduled_at=scheduled_at)

    assert [i["scheduled_at"] for i in interviews_of(client, application_id)] == [
        "2027-01-05T14:30:00",
        "2027-02-01T11:00:00",
        "2027-03-01T09:00:00",
    ]


def test_adding_an_interview_leaves_the_application_alone(client, create, add):
    before = create(status="applied")

    add(before["id"])

    after = client.get(f"/api/applications/{before['id']}").json()
    assert after["status"] == "applied"
    assert len(after["status_events"]) == 1
    assert after["updated_at"] == before["updated_at"]


@pytest.mark.parametrize("field", ["scheduled_at", "kind"])
def test_create_requires_a_time_and_a_kind(client, create, field):
    body = {"scheduled_at": WHEN, "kind": "technical"}
    del body[field]
    url = f"/api/applications/{create()['id']}/interviews"

    assert error_fields(client.post(url, json=body)) == {field}


BAD_TIMES = [
    "2027-01-12T14:30:00Z",
    "2027-01-12T14:30:00+08:00",
    "2027-01-12T14:30:00-05:00",
    1800000000,
    "1800000000",
    "2027-01-12",
    "2027-02-30T10:00",
    "",
    "next Tuesday",
]


@pytest.mark.parametrize("value", BAD_TIMES)
def test_create_rejects_a_time_that_is_not_wall_clock(client, create, value):
    application_id = create()["id"]
    url = f"/api/applications/{application_id}/interviews"

    response = client.post(url, json={"scheduled_at": value, "kind": "technical"})

    assert error_fields(response) == {"scheduled_at"}
    assert interviews_of(client, application_id) == []


@pytest.mark.parametrize(("field", "value"), [("kind", "lunch"), ("outcome", "maybe")])
def test_create_rejects_an_unknown_choice(client, create, field, value):
    body = {"scheduled_at": WHEN, "kind": "technical", field: value}
    url = f"/api/applications/{create()['id']}/interviews"

    assert error_fields(client.post(url, json=body)) == {field}


@pytest.mark.parametrize(
    "typed", ["2027-01-12T14:30", "2027-01-12T14:30:45", "2027-01-12 14:30:59.999"]
)
def test_time_is_kept_as_typed_to_the_minute_and_survives_an_edit(client, add, typed):
    created = add(scheduled_at=typed)
    assert created["scheduled_at"] == WHEN

    # What the edit form sends back.
    updated = client.patch(
        f"/api/interviews/{created['id']}", json={"scheduled_at": created["scheduled_at"][:16]}
    ).json()

    assert updated == created


def test_patch_changes_only_the_fields_sent(client, create, add):
    application_id = create()["id"]
    created = add(application_id, interviewer="Dana", notes="Bring a portfolio")

    response = client.patch(f"/api/interviews/{created['id']}", json={"outcome": "passed"})

    assert response.status_code == 200
    updated = response.json()
    assert updated == {**created, "outcome": "passed", "updated_at": updated["updated_at"]}
    assert interviews_of(client, application_id) == [updated]


def test_patch_can_move_the_time_and_clear_the_optional_text(client, add):
    created = add(interviewer="Dana", notes="Bring a portfolio")

    updated = client.patch(
        f"/api/interviews/{created['id']}",
        json={"scheduled_at": "2027-02-01T09:15", "interviewer": None, "notes": "  "},
    ).json()

    assert updated["scheduled_at"] == "2027-02-01T09:15:00"
    assert updated["interviewer"] is None
    assert updated["notes"] is None
    assert updated["kind"] == "technical"


@pytest.mark.parametrize(
    ("field", "value"),
    [("scheduled_at", None), ("kind", None), ("outcome", None), ("kind", "lunch")]
    + [("scheduled_at", value) for value in BAD_TIMES],
)
def test_patch_rejects_bad_values_and_changes_nothing(client, create, add, field, value):
    application_id = create()["id"]
    created = add(application_id)

    response = client.patch(f"/api/interviews/{created['id']}", json={"notes": "new", field: value})

    assert error_fields(response) == {field}
    assert interviews_of(client, application_id) == [created]


def test_delete_removes_only_that_interview(client, create, add):
    application_id = create()["id"]
    doomed = add(application_id)
    kept = add(application_id, kind="final")

    response = client.delete(f"/api/interviews/{doomed['id']}")

    assert response.status_code == 204
    assert response.content == b""
    assert interviews_of(client, application_id) == [kept]
    assert client.delete(f"/api/interviews/{doomed['id']}").status_code == 404


def test_adding_to_an_unknown_application_is_404(client):
    response = client.post(
        "/api/applications/9999/interviews", json={"scheduled_at": WHEN, "kind": "technical"}
    )

    assert response.status_code == 404
    assert response.json() == {"detail": "Application not found"}


@pytest.mark.parametrize("method", ["patch", "delete"])
def test_unknown_interview_is_404(client, method):
    kwargs = {"json": {"notes": "x"}} if method == "patch" else {}

    response = client.request(method, "/api/interviews/9999", **kwargs)

    assert response.status_code == 404
    assert response.json() == {"detail": "Interview not found"}


@pytest.mark.parametrize("bad_id", ["abc", "0", "99999999999999999999"])
def test_impossible_interview_id_is_422(client, bad_id):
    assert error_fields(client.delete(f"/api/interviews/{bad_id}")) == {"interview_id"}


def test_deleting_an_application_deletes_its_interviews(client, create, add, frozen_now):
    doomed = create(company="Doomed")["id"]
    orphan = add(doomed)
    kept = add(create(company="Kept")["id"])

    assert client.delete(f"/api/applications/{doomed}").status_code == 204

    assert [i["id"] for i in upcoming(client)] == [kept["id"]]
    assert client.delete(f"/api/interviews/{orphan['id']}").status_code == 404


# --- Upcoming ---------------------------------------------------------------


def at(**offset):
    return (NOW + timedelta(**offset)).isoformat()


@pytest.mark.parametrize(
    ("scheduled_at", "listed"),
    [
        (at(days=-30), False),
        (at(minutes=-1), False),
        (at(), True),
        (at(minutes=1), True),
        (at(days=14), True),
        (at(days=14, minutes=1), False),
        (at(days=30), False),
    ],
)
def test_upcoming_runs_from_now_through_14_days(client, add, frozen_now, scheduled_at, listed):
    add(scheduled_at=scheduled_at)

    assert [i["scheduled_at"] for i in upcoming(client)] == ([scheduled_at] if listed else [])


def test_upcoming_window_length_can_be_chosen(client, add, frozen_now):
    add(scheduled_at=at(days=30))

    assert upcoming(client, days=29) == []
    assert len(upcoming(client, days=30)) == 1
    assert len(upcoming(client, days=365)) == 1


@pytest.mark.parametrize("days", ["0", "-1", "366", "soon"])
def test_upcoming_rejects_a_window_out_of_bounds(client, days):
    response = client.get("/api/interviews/upcoming", params={"days": days})

    assert error_fields(response) == {"days"}


def test_upcoming_is_soonest_first_with_company_and_role(client, create, add, frozen_now):
    acme = create(company="Acme", role="Engineer")["id"]
    globex = create(company="Globex", role="Designer", status="rejected")["id"]
    later = add(acme, scheduled_at=at(days=3))
    soon = add(globex, scheduled_at=at(days=1), outcome="failed")
    middle = add(acme, scheduled_at=at(days=2), outcome="passed")

    # Every outcome and every application status is listed.
    assert upcoming(client) == [
        {**soon, "company": "Globex", "role": "Designer"},
        {**middle, "company": "Acme", "role": "Engineer"},
        {**later, "company": "Acme", "role": "Engineer"},
    ]


def test_upcoming_uses_the_local_clock_of_the_server(client, add):
    # An hour either side of local now, so reading the clock in UTC would get one of them wrong
    # on any machine that is not on UTC.
    hour = timedelta(hours=1)
    add(scheduled_at=(datetime.now() - hour).isoformat())
    ahead = add(scheduled_at=(datetime.now() + hour).isoformat())

    assert [i["id"] for i in upcoming(client)] == [ahead["id"]]
