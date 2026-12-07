import logging
from collections import deque
from datetime import datetime, timezone
from threading import Lock
from typing import Any


class RingBufferLogHandler(logging.Handler):
    """Worker servisinin son 400 log kaydını bellekte tutan iş parçacığı güvenli handler."""

    def __init__(self, maxlen: int = 400) -> None:
        super().__init__()
        self._records: deque[dict[str, Any]] = deque(maxlen=maxlen)
        self._lock = Lock()
        self._next_id = 1

    def emit(self, record: logging.LogRecord) -> None:
        try:
            message = record.getMessage()
            if record.exc_info and record.exc_info[1] is not None:
                exc_type = type(record.exc_info[1]).__name__
                exc_msg = str(record.exc_info[1])
                message = f"{message} | {exc_type}: {exc_msg}"

            entry = {
                "id": 0,
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "level": record.levelname,
                "logger": record.name,
                "message": message,
            }
            with self._lock:
                entry["id"] = self._next_id
                self._next_id += 1
                self._records.append(entry)
        except Exception:
            self.handleError(record)

    def list_entries(self, limit: int = 150, after_id: int = 0) -> list[dict[str, Any]]:
        safe_limit = max(1, min(limit, 400))
        with self._lock:
            items = [r for r in self._records if r["id"] > after_id]
        return items[-safe_limit:]

    def clear(self) -> None:
        with self._lock:
            self._records.clear()


log_buffer = RingBufferLogHandler(maxlen=400)


def install_log_buffer() -> None:
    root_logger = logging.getLogger()
    if log_buffer not in root_logger.handlers:
        log_buffer.setLevel(logging.INFO)
        root_logger.addHandler(log_buffer)
