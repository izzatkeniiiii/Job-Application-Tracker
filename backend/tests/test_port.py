import socket

import pytest

from job_application_tracker import require_free_port


def test_start_is_refused_while_the_port_is_taken():
    with socket.socket() as other:
        other.bind(("127.0.0.1", 0))
        other.listen()
        port = other.getsockname()[1]

        with pytest.raises(SystemExit, match="in use"):
            require_free_port(port)

    require_free_port(port)
