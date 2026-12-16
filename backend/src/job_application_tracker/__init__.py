from pathlib import Path

import uvicorn


def main() -> None:
    uvicorn.run(
        "job_application_tracker.app:app",
        host="127.0.0.1",
        port=8000,
        reload=True,
        # Without this, the reloader watches the working directory, frontend/node_modules included.
        reload_dirs=[str(Path(__file__).parent)],
    )
