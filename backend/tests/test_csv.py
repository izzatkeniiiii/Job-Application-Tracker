import csv
import io
from datetime import date

import pytest
from fastapi.testclient import TestClient

from job_application_tracker.app import create_app
from job_application_tracker.services import MAX_CSV_BYTES

COLUMNS = [
    "company",
    "role",
    "location",
    "job_url",
    "status",
    "applied_date",
    "salary_range",
    "contact",
    "notes",
]

# Everything a CSV or a spreadsheet could mangle.
AWKWARD = [
    {
        "company": "Café Zürich, Inc.",
        "role": 'Engineer "II"',
        "location": "Kuala Lumpur; hybrid",
        "job_url": "https://example.com/jobs?a=1,2",
        "status": "interviewing",
        "applied_date": "2026-03-01",
        "salary_range": "80-95k",
        "contact": "Sam <sam@example.com>",
        "notes": 'Line one\n\nLine "two", with commas\r\nLine three\n"',
    },
    {
        "company": '=HYPERLINK("http://evil.example")',
        "role": "+1 Engineer",
        "location": "-",
        "salary_range": "=1+1",
        "contact": "@sam",
        "notes": "- bring a portfolio\n- and references",
    },
    # Values that already look escaped must come back with their apostrophes.
    {
        "company": "'=Already",
        "role": "''-Twice",
        "location": "'quoted'",
        "contact": "'",
        "notes": "'@",
    },
    {"company": "Long", "role": "Winded", "notes": "word, " * 40_000},
    {"company": "Blank Date", "role": "Applied", "status": "applied", "applied_date": None},
]


def upload(client, content: bytes | str):
    if isinstance(content, str):
        content = content.encode("utf-8")
    return client.post("/api/import", files={"file": ("jobs.csv", content, "text/csv")})


def report(client, content):
    response = upload(client, content)
    assert response.status_code == 200, response.text
    return response.json()


def applications(client):
    """Every application, oldest first."""
    rows = client.get("/api/applications").json()
    return sorted(rows, key=lambda row: row["id"])


def records(client):
    """What a CSV carries: no ids or timestamps."""
    return [{name: row[name] for name in COLUMNS} for row in applications(client)]


def exported_cells(client):
    text = client.get("/api/export.csv").content.decode("utf-8-sig")
    return list(csv.reader(io.StringIO(text, newline="")))


@pytest.fixture
def other_client(tmp_path):
    """A second, empty tracker."""
    with TestClient(create_app(tmp_path / "other" / "tracker.db")) as client:
        yield client


def add_awkward(client, create):
    for fields in AWKWARD:
        created = create(**fields)
        # Creating as applied fills today's date in. Clear it, so the blank one is exported.
        if fields.get("applied_date", "") is None:
            client.patch(f"/api/applications/{created['id']}", json={"applied_date": None})


# --- Export -----------------------------------------------------------------


def test_export_is_a_dated_csv_download_with_a_byte_order_mark(client, create):
    create(company="Café")

    response = client.get("/api/export.csv")

    assert response.headers["content-type"] == "text/csv; charset=utf-8"
    today = date.today().isoformat()
    assert response.headers["content-disposition"] == (
        f'attachment; filename="job-applications-{today}.csv"'
    )
    assert response.content.startswith(b"\xef\xbb\xbfcompany,role,")
    assert "Café" in response.content.decode("utf-8-sig")


def test_export_has_the_header_and_every_application_whatever_the_list_shows(client, create):
    create(company="Acme", status="rejected")
    create(company="Globex", applied_date="2026-02-03")

    header, *rows = exported_cells(client)

    assert header == COLUMNS
    assert rows == [
        ["Acme", "Engineer", "", "", "rejected", "", "", "", ""],
        ["Globex", "Engineer", "", "", "wishlist", "2026-02-03", "", "", ""],
    ]


def test_export_of_an_empty_tracker_is_the_header_alone(client):
    assert exported_cells(client) == [COLUMNS]


def test_export_escapes_cells_a_spreadsheet_would_run(client, create):
    create(company="=1+1", role="+x", location="-x", contact="@x", notes="'=x", salary_range="a=b")

    _, row = exported_cells(client)

    assert dict(zip(COLUMNS, row, strict=True)) == {
        "company": "'=1+1",
        "role": "'+x",
        "location": "'-x",
        "job_url": "",
        "status": "wishlist",
        "applied_date": "",
        "salary_range": "a=b",
        "contact": "'@x",
        "notes": "''=x",
    }


# --- Round trip -------------------------------------------------------------


def test_export_then_import_into_an_empty_tracker_gives_the_same_records(
    client, create, other_client
):
    add_awkward(client, create)
    exported = client.get("/api/export.csv").content

    assert report(other_client, exported) == {"added": len(AWKWARD), "skipped": 0, "rejected": []}

    assert records(other_client) == records(client)
    assert records(other_client)[-1]["applied_date"] is None
    assert other_client.get("/api/export.csv").content == exported


def test_importing_the_same_file_again_adds_nothing(client, create, other_client):
    add_awkward(client, create)
    exported = client.get("/api/export.csv").content
    report(other_client, exported)

    assert report(other_client, exported) == {"added": 0, "skipped": len(AWKWARD), "rejected": []}
    assert len(applications(other_client)) == len(AWKWARD)
    # Into the tracker it came from, too.
    assert report(client, exported)["added"] == 0


# --- Rows -------------------------------------------------------------------


def test_bad_rows_are_reported_by_spreadsheet_row_and_the_rest_are_imported(client):
    result = report(
        client,
        "company,role\nAcme,Engineer\n,Designer\nGlobex,  \n   ,\nInitech,Analyst\n",
    )

    assert result == {
        "added": 2,
        "skipped": 0,
        "rejected": [
            {"row": 3, "reason": "company is required"},
            {"row": 4, "reason": "role is required"},
        ],
    }
    assert [row["company"] for row in applications(client)] == ["Acme", "Initech"]


@pytest.mark.parametrize(
    "value",
    ["01/03/2026", "2026-13-01", "2026-02-30", "2026-3-1", "20260301", "1767225600", "tomorrow"]
    + ["2026-03-01T00:00:00"],
)
def test_a_date_not_written_year_month_day_is_rejected_and_says_so(client, value):
    result = report(client, f"company,role,applied_date\nAcme,Engineer,{value}\n")

    assert result["added"] == 0
    assert result["rejected"] == [
        {"row": 2, "reason": "applied_date must be a real date written YYYY-MM-DD"}
    ]


@pytest.mark.parametrize(
    ("column", "value", "reason"),
    [
        (
            "status",
            "hired",
            "status must be one of wishlist, applied, interviewing, offer, rejected, ghosted",
        ),
        ("job_url", "example.com/jobs", "job_url must start with http:// or https://"),
        ("company", "x" * 201, "company must be 200 characters or fewer"),
    ],
)
def test_a_value_the_form_would_refuse_is_rejected(client, column, value, reason):
    row = {"company": "Acme", "role": "Engineer", column: value}

    result = report(client, f"{','.join(row)}\n{','.join(row.values())}\n")

    assert result == {"added": 0, "skipped": 0, "rejected": [{"row": 2, "reason": reason}]}


def test_one_reason_names_everything_wrong_with_the_row(client):
    result = report(client, "company,role,status,applied_date\n,Engineer,nope,soon\n")

    assert result["rejected"][0]["reason"] == (
        "company is required; status must be one of wishlist, applied, interviewing, offer, "
        "rejected, ghosted; applied_date must be a real date written YYYY-MM-DD"
    )


def test_headers_and_statuses_ignore_case_and_spaces_and_blank_status_is_wishlist(client):
    report(
        client,
        " Company ,ROLE, Status,Applied_Date\n"
        "Acme,Engineer, OFFER , 2026-03-01 \n"
        "Globex,Engineer,,\n"
        "Initech,Engineer,   ,\n",
    )

    assert [(row["status"], row["applied_date"]) for row in applications(client)] == [
        ("offer", "2026-03-01"),
        ("wishlist", None),
        ("wishlist", None),
    ]


def test_unknown_columns_extra_cells_and_short_rows_are_accepted(client):
    result = report(
        client,
        "id,company,,role,created_at,,location\n"
        "7,Acme,x,Engineer,yesterday,y,Penang,spare,cells\n"
        "8,Globex,,Designer\n",
    )

    assert result == {"added": 2, "skipped": 0, "rejected": []}
    assert [(row["company"], row["location"]) for row in applications(client)] == [
        ("Acme", "Penang"),
        ("Globex", None),
    ]


def test_blank_lines_are_skipped_but_still_count_as_rows_and_a_multi_line_cell_is_one(client):
    result = report(
        client,
        'company,role,notes\r\nAcme,Engineer,"one\r\ntwo\r\nthree"\r\n\r\n,,\r\n,Designer,\r\n',
    )

    assert result == {
        "added": 1,
        "skipped": 0,
        "rejected": [{"row": 5, "reason": "company is required"}],
    }


@pytest.mark.parametrize("encoding", ["utf-8", "utf-8-sig", "cp1252"])
def test_accents_survive_the_encodings_a_spreadsheet_saves(client, encoding):
    report(client, "company,role\nCafé Zürich €,Engineer\n".encode(encoding))

    assert applications(client)[0]["company"] == "Café Zürich €"


def test_a_header_with_no_rows_adds_nothing(client):
    assert report(client, "company,role\n") == {"added": 0, "skipped": 0, "rejected": []}


# --- Duplicates and history -------------------------------------------------


def test_a_duplicate_matches_company_role_and_applied_date_ignoring_case(client, create):
    create(company="Ärger GmbH", role="Engineer", applied_date="2026-03-01")

    result = report(
        client,
        "company,role,applied_date\n"
        "ärger gmbh,ENGINEER,2026-03-01\n"  # already in the tracker
        "Ärger GmbH,Engineer,2026-03-02\n"
        "Ärger GmbH,Engineer,\n"
        "ÄRGER GMBH,engineer,\n",  # same as the row above
    )

    assert result == {"added": 2, "skipped": 2, "rejected": []}


def test_an_applied_row_without_a_date_stays_without_one_and_gets_its_history(client):
    report(client, "company,role,status\nAcme,Engineer,applied\n")

    [imported] = applications(client)
    assert imported["applied_date"] is None
    events = client.get(f"/api/applications/{imported['id']}").json()["status_events"]
    assert [(event["from_status"], event["to_status"]) for event in events] == [(None, "applied")]


# --- Files that cannot be read as a whole -----------------------------------


@pytest.mark.parametrize(
    ("content", "message"),
    [
        (b"", "empty"),
        (b"\xef\xbb\xbf \r\n\r\n", "empty"),
        (b"name,role\nAcme,Engineer\n", "no company column"),
        (b"company,title\nAcme,Engineer\n", "no role column"),
        (b"company;role\nAcme;Engineer\n", "no company or role column"),
        (b"company,role,Company\nAcme,Engineer,Globex\n", "names the company column twice"),
        (
            b'company,role\nAcme,Engineer\nGlobex,"Designer\nInitech,QA\n',
            "Row 3 has broken quoting",
        ),
        (b'company,role\nAcme,Engineer\n"Glob"ex,Designer\n', "Row 3 has broken quoting"),
        (b"PK\x03\x04\x14\x00\x06\x00[Content_Types].xml", "not a CSV file"),
        ("company,role\nAcme,Engineer\n".encode("utf-16"), "not a CSV file"),
        (b"company,role\n\x81\x8d,Engineer\n", "Could not read the text"),
        (b"\xef\xbb\xbfcompany,role\nCaf\xe9,Engineer\n", "Could not read the text"),
        (b"company,role\n" + b"a,b\n" * (MAX_CSV_BYTES // 4), "larger than 10 MB"),
    ],
    ids=[
        "empty",
        "blank",
        "no company",
        "no role",
        "semicolons",
        "repeated header",
        "unclosed quote",
        "text after a quote",
        "xlsx",
        "utf-16",
        "no known encoding",
        "broken utf-8",
        "too large",
    ],
)
def test_a_file_that_cannot_be_read_imports_nothing_and_says_why(client, content, message):
    response = upload(client, content)

    assert response.status_code == 422, response.text
    assert message in response.json()["detail"]
    assert applications(client) == []


@pytest.mark.parametrize(
    "origin, status",
    [
        ("https://evil.example", 403),
        ("http://localhost.evil.example", 403),
        ("null", 403),
        ("http://localhost:5173", 200),
        ("http://127.0.0.1:8000", 200),
    ],
)
def test_import_is_refused_from_another_site(client, origin, status):
    response = client.post(
        "/api/import",
        files={"file": ("a.csv", "company,role\nAcme,Engineer\n")},
        headers={"Origin": origin},
    )

    assert response.status_code == status
    assert client.get("/api/stats").json()["total"] == (1 if status == 200 else 0)
