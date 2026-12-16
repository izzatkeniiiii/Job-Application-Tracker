# Job Application Tracker: implementation plan

## 1. Context

A personal web app for tracking job applications on one machine. It replaces a spreadsheet: one place to log each application, see where it stands, record interviews, and see how the search is going overall.

The repo today is an empty `uv` scaffold: `pyproject.toml`, `uv.lock`, a `.venv` on Python 3.12.10, and `src/job_application_tracker/__init__.py`. There is no application code yet.

**Known blocker.** `README.md` is saved as UTF-16. `uv` fails to build the package with "stream did not contain valid UTF-8", so no dependency can be installed until it is rewritten as UTF-8. Phase 0 fixes this first.

## 2. Decisions

| Topic | Decision | Reason |
| --- | --- | --- |
| Users | One user, localhost only | Personal tool |
| Auth | None | The API binds to `127.0.0.1`, so nothing else on the network can reach it |
| Database | SQLite file at `backend/data/tracker.db` | No server to run, and one file is easy to back up |
| Azurite / blob storage | Not used | No file uploads and no Azure deployment |
| Migrations | None. Tables are created on startup | All tables are designed in this plan. Alembic is added only if a column must change later |
| Commits | Made by the user | Each phase leaves its changes uncommitted for review |

## 3. Tech stack

Versions resolve at install time and are pinned by `uv.lock` and `frontend/package-lock.json`.

**Backend**, in `backend/`, managed by `uv`
- Python 3.12
- FastAPI for the HTTP API
- Uvicorn as the server, with reload in development
- SQLModel, which is SQLAlchemy plus Pydantic, for tables and request/response schemas
- python-multipart, for the CSV upload (Phase 6)
- Dev tools: pytest, httpx (for FastAPI's `TestClient`), ruff (lint and format)

**Frontend**, in `frontend/`, managed by npm (Node 26, npm 11 installed)
- React with TypeScript, built with Vite (`react-ts` template)
- Plain CSS. One global stylesheet with CSS variables, plus one CSS file per component. No UI library
- React Router for the list, board and detail pages
- Native `fetch` through one typed wrapper. No React Query or Redux
- Native HTML5 drag and drop for the Kanban board, with no library
- Dev tools: ESLint (from the template), Vitest and React Testing Library for component tests

**How it runs in development:** two terminals.
- `uv run job-application-tracker` in `backend/` serves the API on `http://127.0.0.1:8000`.
- `npm run dev` in `frontend/` serves the UI on `http://localhost:5173`.

Vite proxies `/api` to the backend, so the browser sees one origin and no CORS setup is needed.

## 4. Requirements

### 4.1 Functional

**Applications**
- R1. Create an application. Company and role are required. Location, job URL, applied date, salary range, contact and notes are optional.
- R2. Each application has one status: `wishlist`, `applied`, `interviewing`, `offer`, `rejected` or `ghosted`. New applications default to `wishlist`.
- R3. Edit any field of an application.
- R4. Delete an application after confirming. Its status history and interviews are deleted with it.
- R5. List all applications in a table showing company, role, status, applied date and last updated.
- R6. Filter the list by one or more statuses.
- R7. Search the list by text matching company or role, case-insensitive.
- R8. Sort the list by applied date, last updated or company, in either direction. The default is last updated, newest first.
- R9. When an application moves to `applied` and has no applied date, set the applied date to today.
- R10. A job URL must start with `http://` or `https://`. It shows as a link that opens in a new tab.

**Status history**
- R11. Every status change is recorded with its old status, new status and time, including the first status when the application is created.
- R12. The detail page shows the status history as a timeline, oldest first.

**Interviews**
- R13. Add several interviews to an application. Each has a date and time, a type (`phone_screen`, `technical`, `behavioral`, `onsite`, `final`, `other`), an optional interviewer, notes, and an outcome (`pending`, `passed`, `failed`, default `pending`).
- R14. Edit and delete interviews.
- R15. The dashboard shows upcoming interviews: the next 14 days, soonest first, each linking to its application.

**Overview**
- R16. A summary bar shows the total number of applications and the count per status. Clicking a count filters the list to that status.

**Kanban board**
- R17. A board view has one column per status, with a card per application showing company, role and applied date.
- R18. Dragging a card to another column changes its status, and the change is recorded as in R11.
- R19. Each card also has a status menu, so status can be changed without dragging.
- R20. The board uses the same search as the list.

**CSV import and export**
- R21. Export all applications as a CSV file with one row per application and a header row.
- R22. Import applications from a CSV with the same columns. Company and role are required. Other columns are optional and unknown columns are ignored.
- R23. Importing reports how many rows were added, how many were skipped as duplicates, and which rows were rejected, with their row number and reason.
- R24. A duplicate is a row whose company, role and applied date match an existing application, ignoring case. Duplicates are skipped, so importing the same file twice adds nothing the second time.

### 4.2 Non-functional

- N1. Data survives restarts of the backend and of the computer.
- N2. The API only listens on `127.0.0.1`.
- N3. Invalid input returns HTTP 422 with the field that failed. A missing record returns 404. The UI shows these as readable messages, not a blank screen.
- N4. Every page has a loading state, an empty state with a call to action, and an error state.
- N5. The UI works with the keyboard alone. Forms have labels, the modal traps focus and closes with Escape, and status is never shown by color alone.
- N6. Usable from 1024 px wide up. A phone layout is not required.
- N7. In `backend/`, `uv run pytest` and `uv run ruff check`, and in `frontend/`, `npm run lint`, `npm run test` and `npm run build` all pass at the end of every phase.

### 4.3 Out of scope

Login and multiple users, file attachments, email or calendar sync, reminders and notifications, deployment, and a mobile layout.

## 5. Data model

Every table is designed now. History must be recorded from the first application, or early records would have none.

```
Application
  id              int, primary key
  company         str, 1-200 chars, required
  role            str, 1-200 chars, required
  location        str | null
  job_url         str | null, http(s) only
  status          Status, default "wishlist"
  applied_date    date | null
  salary_range    str | null, free text such as "80-95k"
  contact         str | null
  notes           str | null, long text
  created_at      datetime, UTC, set on insert
  updated_at      datetime, UTC, set on every update

StatusEvent
  id              int, primary key
  application_id  FK -> Application.id, ON DELETE CASCADE
  from_status     Status | null   (null for the creation event)
  to_status       Status
  changed_at      datetime, UTC

Interview
  id              int, primary key
  application_id  FK -> Application.id, ON DELETE CASCADE
  scheduled_at    datetime
  kind            InterviewKind
  interviewer     str | null
  notes           str | null
  outcome         InterviewOutcome, default "pending"
  created_at, updated_at
```

Indexes cover `Application.status`, `Application.updated_at`, `StatusEvent.application_id` and `Interview.scheduled_at`.

SQLite ignores foreign keys unless asked, so `db.py` runs `PRAGMA foreign_keys=ON` on every connection. Cascade deletes depend on it.

**Where status changes happen.** One function, `set_status(session, app, new_status)` in `services.py`, changes the status, writes the `StatusEvent`, and applies R9. Create, update, Kanban drag and CSV import all go through it, so no path can skip the history.

## 6. API

All routes are under `/api`. Request and response bodies are JSON unless noted.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Returns `{"status": "ok"}` |
| GET | `/api/applications` | List. Query: `status` (repeatable), `q`, `sort` (`applied_date`, `updated_at`, `company`), `order` (`asc`, `desc`) |
| POST | `/api/applications` | Create. Returns 201 with the application |
| GET | `/api/applications/{id}` | Detail, with `status_events` and `interviews` included |
| PATCH | `/api/applications/{id}` | Partial update. A status change goes through `set_status` |
| DELETE | `/api/applications/{id}` | Delete. Returns 204 |
| GET | `/api/stats` | `{"total": n, "by_status": {status: n}}`, with every status present even at 0 |
| POST | `/api/applications/{id}/interviews` | Add an interview. Returns 201 |
| PATCH | `/api/interviews/{id}` | Update an interview |
| DELETE | `/api/interviews/{id}` | Delete an interview. Returns 204 |
| GET | `/api/interviews/upcoming?days=14` | Upcoming interviews with company and role |
| GET | `/api/export.csv` | Download all applications as `text/csv` |
| POST | `/api/import` | Multipart upload of a CSV. Returns `{"added": n, "skipped": n, "rejected": [{"row": n, "reason": str}]}` |

## 7. File layout

```
README.md                         rewritten as UTF-8, with setup and run steps
docs/PLAN.md                      this file
backend/
  pyproject.toml                  deps, scripts, ruff and pytest config
  data/                           SQLite database (gitignored)
  src/job_application_tracker/
    __init__.py                   main(): runs uvicorn on 127.0.0.1:8000 with reload
    app.py                        FastAPI app, lifespan creates tables, includes routers
    db.py                         engine, foreign-keys pragma, get_session dependency
    models.py                     enums, tables, Create/Update/Read schemas
    services.py                   set_status and CSV parsing, with no HTTP code
    routes/applications.py        application CRUD and stats
    routes/interviews.py          interview routes
    routes/csv_io.py              import and export
  tests/
    conftest.py                   temp-database session and TestClient fixtures
    test_applications.py
    test_status_history.py
    test_interviews.py
    test_csv.py
frontend/
  vite.config.ts                  /api proxy to 127.0.0.1:8000
  src/types.ts                    Status, Application, Interview, Stats types
  src/api.ts                      typed fetch wrapper that turns 4xx/5xx into readable errors
  src/main.tsx, src/App.tsx       router and layout (header, nav, summary bar)
  src/styles/global.css           CSS variables: colors per status, spacing, fonts
  src/pages/ListPage.tsx          filters, search, sort, table
  src/pages/BoardPage.tsx         Kanban
  src/pages/DetailPage.tsx        fields, timeline, interviews
  src/components/                 ApplicationForm, Modal, StatusBadge, SummaryBar,
                                  Timeline, InterviewList, InterviewForm,
                                  UpcomingInterviews, ImportDialog, each with its .css
```

## 8. Phases

Each phase ends in a state that can be checked before the next starts. Every phase finishes with the N7 checks passing and the README updated if the run steps changed.

### Phase 0. Foundation

Builds:
- [x] Rewrite `README.md` as UTF-8. This unblocks `uv`.
- [x] Add the backend dependencies and dev tools with `uv add`. Add ruff and pytest config to `pyproject.toml`. SQLModel and python-multipart are added in Phases 1 and 6, which first use them.
- [x] Add `data/`, `frontend/node_modules/` and `frontend/dist/` to `.gitignore`.
- [x] Add `app.py` with `/api/health`, and `main()` in `__init__.py` to start uvicorn.
- [x] Scaffold `frontend/` with Vite `react-ts`. Add the `/api` proxy, React Router, Vitest and React Testing Library. Replace the demo page with a page that calls `/api/health` and shows the result.

Done when:
- [x] `uv run job-application-tracker` starts, and `http://127.0.0.1:8000/api/health` returns `{"status":"ok"}`.
- [x] `npm run dev` starts, and `http://localhost:5173` shows "API: ok". With the backend stopped, it shows a clear error.
- [x] The N7 checks pass, with one smoke test on each side.

### Phase 1. Data model and applications API

Depends on Phase 0. Covers R1-R11 and R16 on the backend.

Builds:
- [x] Add `models.py` with all three tables and their schemas, plus `db.py` with the foreign-keys pragma.
- [x] Add `services.set_status`.
- [x] Add the application routes and `/api/stats`.
- [x] Add tests using a temporary database per test:
  - create, read, update and delete
  - 422 on a missing company or a bad URL, and 404 on an unknown id
  - status, search and sort filters
  - a creation event plus one event per status change, and none when the status is unchanged
  - R9's applied date
  - stats with zero counts
  - cascade delete

Done when:
- [x] `uv run pytest` passes.
- [x] In Swagger at `http://127.0.0.1:8000/docs`, an application created, moved to `applied`, then fetched shows two status events and today's applied date. Checked with the same requests over HTTP, not by clicking in Swagger.
- [x] After restarting the backend, the application is still there.

### Phase 2. List view

Depends on Phase 1. Covers R1-R10 and R16 in the UI, plus N3-N6.

Builds:
- [x] Add `types.ts` and `api.ts`.
- [x] Add `global.css` with a distinct color and label per status.
- [x] Add the summary bar, list page, form modal and delete confirmation. The summary bar sits on the list page, not the app layout, since only this page uses it so far.
- [x] Keep filters, search and sort in the URL query string, so reload and the back button keep them.
- [x] Add component tests:
  - the form shows field errors from a 422
  - the status badge shows its text label

Done when:
- [x] In the browser, adding three applications in different statuses updates the summary counts.
- [x] Clicking a count filters the table.
- [x] Searching part of a company name narrows the table.
- [x] Editing a row saves, deleting asks first then removes it, and the empty state shows when nothing matches.
- [x] The whole flow works with only Tab, Enter and Escape. Checkboxes and dropdowns also use Space and arrow keys, as native controls do.

### Phase 3. Detail page and status timeline

Depends on Phase 2. Covers R12.

Builds:
- [x] Add `DetailPage` at `/applications/:id`, opened by clicking a row.
- [x] Show all fields, an edit button using the same form, and a `Timeline` of status events.
- [x] Show a not-found state for an unknown id.

Done when:
- [x] Changing an application's status twice shows three timeline entries, oldest first, with dates.
- [x] `/applications/9999` shows the not-found state.

### Phase 4. Interviews

Depends on Phase 3. Covers R13-R15.

Builds:
- [x] Add the interview routes, the upcoming endpoint, and tests:
  - create, update and delete
  - 404 for an unknown application
  - the upcoming window excludes past interviews and those over 14 days away
  - deleting an application deletes its interviews
- [x] Add an interview list and form on the detail page.
- [x] Add an upcoming-interviews panel on the list page.

Done when:
- [x] An interview added for tomorrow shows on the detail page and in the upcoming panel.
- [x] Marking it `passed` updates both.
- [x] An interview 30 days out appears on the detail page only.

### Phase 5. Kanban board

Depends on Phase 3, because its checks use the status timeline. It can run in parallel with Phase 4. Covers R17-R20.

Builds:
- [x] Add `BoardPage` at `/board`, with a nav link from the header.
- [x] Use native drag and drop. The card moves at once, and if the save fails it moves back with an error message.
- [x] Add a status menu on each card for keyboard users.
- [x] Share the search box with the list.

Done when:
- [x] Dragging a card from Applied to Interviewing persists after a reload.
- [x] The application's timeline shows the change.
- [x] Changing status from the card menu works with the keyboard alone.
- [x] With the backend stopped, a drag moves back and shows an error.

### Phase 6. CSV import and export

Depends on Phase 2, because it adds buttons to the list page. The backend half needs only Phase 1. Covers R21-R24.

Builds:
- [x] Add CSV parsing in `services.py`, using the standard `csv` module.
- [x] Add the export and import routes.
- [x] Add tests:
  - export then import into an empty database gives the same records
  - importing the same file twice adds nothing the second time
  - a row missing its company is rejected with its row number
  - a bad status or date is rejected
  - unknown columns are ignored
- [x] Add export and import buttons on the list page, with an import dialog that shows the report.

Done when:
- [x] An exported file opens in Excel with the right columns.
- [x] Importing it into a fresh database restores every application.
- [x] Importing it again reports every row as skipped.
- [x] A hand-edited file with one bad row reports that row and imports the rest.

## 9. Final check, after Phase 6

- [x] Delete `backend/data/tracker.db`, then follow only the README from a fresh terminal to get the app running.
- [x] Full flow:
  1. Import a CSV of about 20 applications.
  2. Filter, search and sort the list.
  3. Drag two cards on the board.
  4. Add an interview.
  5. Check both timelines and the upcoming panel.
  6. Export, then delete one application.
  7. Restart both servers and confirm everything else is still there.
- [x] The N7 checks pass.

Run on 2026-12-16 on a fresh copy of the project, so the real database was not deleted. Step 7 restarted the servers on spare ports, because the real app was running on port 8000 by then.
