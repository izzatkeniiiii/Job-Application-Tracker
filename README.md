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

Use two terminals, both starting at the repository root.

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
