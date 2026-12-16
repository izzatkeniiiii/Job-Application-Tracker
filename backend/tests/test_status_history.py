from datetime import date

import pytest
from sqlalchemy.exc import IntegrityError

from job_application_tracker.models import Application


def today():
    return date.today().isoformat()


def patch(client, application_id, **changes):
    response = client.patch(f"/api/applications/{application_id}", json=changes)
    assert response.status_code == 200, response.text
    return response.json()


def history(client, application_id):
    events = client.get(f"/api/applications/{application_id}").json()["status_events"]
    return [(event["from_status"], event["to_status"]) for event in events]


@pytest.mark.parametrize("status", ["wishlist", "offer"])
def test_creation_records_the_first_status(client, create, status):
    created = create(status=status)

    assert history(client, created["id"]) == [(None, status)]


def test_each_change_adds_one_event_oldest_first(client, create):
    application_id = create()["id"]

    for status in ("applied", "interviewing", "rejected", "applied"):
        patch(client, application_id, status=status)

    assert history(client, application_id) == [
        (None, "wishlist"),
        ("wishlist", "applied"),
        ("applied", "interviewing"),
        ("interviewing", "rejected"),
        ("rejected", "applied"),
    ]


def test_an_unchanged_status_adds_no_event(client, create):
    application_id = create(status="applied")["id"]

    patch(client, application_id, status="applied")
    patch(client, application_id, notes="no status here")

    assert history(client, application_id) == [(None, "applied")]


def test_a_row_that_skipped_set_status_is_refused(session):
    session.add(Application(company="Acme", role="Engineer"))

    with pytest.raises(IntegrityError):
        session.commit()


# --- R9 ---------------------------------------------------------------------


def test_creating_as_applied_sets_today(create):
    assert create(status="applied")["applied_date"] == today()


def test_creating_as_applied_keeps_a_given_date(create):
    assert create(status="applied", applied_date="2026-01-02")["applied_date"] == "2026-01-02"


def test_moving_to_applied_sets_today(client, create):
    application_id = create()["id"]

    assert patch(client, application_id, status="applied")["applied_date"] == today()


def test_moving_to_applied_with_a_null_date_still_sets_today(client, create):
    application_id = create()["id"]

    updated = patch(client, application_id, status="applied", applied_date=None)

    assert updated["applied_date"] == today()


def test_moving_to_applied_never_overwrites_a_date(client, create):
    stored = create(applied_date="2026-01-02")["id"]
    sent = create()["id"]

    assert patch(client, stored, status="applied")["applied_date"] == "2026-01-02"
    moved = patch(client, sent, status="applied", applied_date="2026-02-03")
    assert moved["applied_date"] == "2026-02-03"


@pytest.mark.parametrize("status", ["wishlist", "interviewing", "rejected"])
def test_other_statuses_set_no_date(client, create, status):
    application_id = create()["id"]

    assert patch(client, application_id, status=status)["applied_date"] is None


def test_a_cleared_date_stays_cleared_while_the_status_is_unchanged(client, create):
    application_id = create(status="applied")["id"]

    patch(client, application_id, applied_date=None)
    updated = patch(client, application_id, status="applied")

    assert updated["applied_date"] is None
