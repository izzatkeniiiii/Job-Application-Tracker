# Job Application Tracker

A personal web app to track job applications on one machine. See [docs/PLAN.md](docs/PLAN.md) for the plan.

## Prerequisites

- [uv](https://docs.astral.sh/uv/), which installs Python 3.12 if you don't have it
- Node 26 and npm 11

## Setup

The backend is in `backend/` and the frontend is in `frontend/`. Run these from the repository root.

```sh
cd backend
uv sync
cd ../frontend
npm install
```

## Run

Use two terminals, both starting at the repository root. Ports 8000 and 5173 must be free. Press Ctrl+C to stop a server.

The first terminal serves the API on <http://127.0.0.1:8000>:

```sh
cd backend
uv run job-application-tracker
```

The second terminal serves the UI on <http://localhost:5173>:

```sh
cd frontend
npm run dev
```

## CSV import and export

On the list page, **Export all** downloads every application as `job-applications-YYYY-MM-DD.csv`, whatever the filters show. **Import CSV** adds applications from a file and reports the rows it added, skipped and rejected.

The first row names the columns. Only `company` and `role` are required, and unknown columns are ignored:

```
company,role,location,job_url,status,applied_date,salary_range,contact,notes
```

- `applied_date` is written `YYYY-MM-DD`. A blank one stays blank, even for an `applied` row.
- `status` is `wishlist`, `applied`, `interviewing`, `offer`, `rejected` or `ghosted`. Blank means `wishlist`.
- A row is skipped as a duplicate if its company, role and applied date match an application you have, ignoring case.
- A cell starting with `=`, `+`, `-` or `@` is exported with an apostrophe in front, so a spreadsheet does not run it as a formula. Import takes it off again.

If you edit a file in Excel:

- Before saving, format the `applied_date` column as `yyyy-mm-dd` (Format Cells, Custom). Otherwise Excel rewrites the dates in your regional format and those rows are rejected.
- Excel cuts a cell off at 32,767 characters. Do not save over a file with longer notes.

The CSV holds applications only, not status history or interviews. For a full backup, stop the app and copy `backend/data/tracker.db`.

## Check

From `backend/`:

```sh
uv run pytest
uv run ruff check
```

From `frontend/`:

```sh
npm run lint
npm run test
npm run build
```
