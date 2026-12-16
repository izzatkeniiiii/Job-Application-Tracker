import socket
from pathlib import Path

import uvicorn

PORT = 8000


def require_free_port(port: int) -> None:
    """Exit if something already listens on the port.

    With reload on, Windows lets a second server share the port and says nothing. The UI then
    reads and writes whichever server started first, which may hold a different database.
    """
    with socket.socket() as probe:
        try:
            probe.bind(("127.0.0.1", port))
        except OSError:
            raise SystemExit(f"Port {port} is in use. Is the tracker already running?") from None


def main() -> None:
    require_free_port(PORT)
    uvicorn.run(
        "job_application_tracker.app:app",
        host="127.0.0.1",
        port=PORT,
        reload=True,
        # Without this, the reloader watches the working directory, frontend/node_modules included.
        reload_dirs=[str(Path(__file__).parent)],
    )
