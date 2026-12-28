"""In-memory log of everything the worker logs since it started (served by GET /v1/logs)."""

import collections
import datetime
import logging
import re
import sys
import threading

CAPACITY = 2000
MAX_MESSAGE = 4000
MASK = "[redacted]"
MIN_SECRET_LENGTH = 6
_SECRET_NAME = re.compile(r"(KEY|SECRET|TOKEN|PASSWORD)$", re.I)
_PASSWORD = re.compile(r"""(\b(?:password|passwd|pwd)["']?\s*[=:]\s*["']?)[^\s&,;"'}]+""", re.I)
_TOKEN = re.compile(r"""(\b(?:secret|token|api[_-]?key|access[_-]?token)["']?\s*=\s*["']?)[^\s&,;"'}]+""", re.I)
_JSON_TOKEN = re.compile(r'("(?:secret|token|api[_-]?key|access[_-]?token|refresh[_-]?token)"\s*:\s*")[^"]*', re.I)
_BEARER = re.compile(r"\bBearer\s+[A-Za-z0-9._~+/=-]+", re.I)
_URL_PASSWORD = re.compile(r"(\b[a-z][a-z0-9+.-]*://[^\s:/@]+:)[^\s@/]+@", re.I)


class LogBuffer:
    """Thread-safe ring buffer of ``{seq, at, level, message}`` lines with secrets removed."""

    def __init__(self, capacity=CAPACITY):
        self._lines = collections.deque(maxlen=capacity)
        self._lock = threading.Lock()
        self._seq = 0
        self._secrets = set()

    def add_secret(self, value):
        if value and len(value) >= MIN_SECRET_LENGTH:
            with self._lock:
                self._secrets.add(value)

    def add_env(self, env):
        for name, value in env.items():
            if value and _SECRET_NAME.search(name):
                self.add_secret(value)

    def redact(self, text):
        with self._lock:
            secrets = sorted(self._secrets, key=len, reverse=True)
        for secret in secrets:
            text = text.replace(secret, MASK)
        text = _URL_PASSWORD.sub(lambda m: m.group(1) + MASK + "@", text)
        text = _BEARER.sub("Bearer " + MASK, text)
        text = _PASSWORD.sub(lambda m: m.group(1) + MASK, text)
        text = _TOKEN.sub(lambda m: m.group(1) + MASK, text)
        return _JSON_TOKEN.sub(lambda m: m.group(1) + MASK, text)

    def add(self, level, message):
        text = self.redact(str(message))[:MAX_MESSAGE]
        now = datetime.datetime.now(datetime.timezone.utc)
        at = now.strftime("%Y-%m-%dT%H:%M:%S.") + "%03dZ" % (now.microsecond // 1000)
        with self._lock:
            self._seq += 1
            self._lines.append({"seq": self._seq, "at": at, "level": level, "message": text})

    def since(self, after):
        """Lines newer than ``after``. A cursor past the newest line means the worker restarted: return all, reset."""
        with self._lock:
            reset = after > self._seq
            lines = list(self._lines) if reset else [l for l in self._lines if l["seq"] > after]
            return {"lines": lines, "nextAfter": self._seq, "reset": reset}

    def clear(self):
        """Forgets every line. The numbering goes on, so cursors stay valid."""
        with self._lock:
            self._lines.clear()
            return {"nextAfter": self._seq}


BUFFER = LogBuffer()
LOGGER = logging.getLogger("jobbuddy_scraper")
_LEVELS = {logging.WARNING: "warn", logging.ERROR: "error", logging.CRITICAL: "error"}


class _BufferHandler(logging.Handler):
    def __init__(self, buffer):
        super().__init__()
        self.buffer = buffer

    def emit(self, record):
        try:
            message = record.getMessage()
            if record.exc_info:
                message += "\n" + logging.Formatter().formatException(record.exc_info)
            self.buffer.add(_LEVELS.get(record.levelno, "info"), message)
        except Exception:
            pass  # logging must never raise into the caller


class _StderrTee:
    """Passes everything through to the real stderr and copies complete lines into the buffer."""

    def __init__(self, inner, buffer):
        self._inner, self._buffer, self._partial = inner, buffer, ""

    def write(self, data):
        n = self._inner.write(data)
        self._partial += data
        *done, self._partial = self._partial.split("\n")
        for line in done:
            if line.strip():
                self._buffer.add("error", line.rstrip())
        return n

    def __getattr__(self, name):
        return getattr(self._inner, name)


_installed = False
_install_lock = threading.Lock()


def install(token=None, env=None, capture_stderr=True):
    """Route the worker's logging, uncaught exceptions and stderr into BUFFER. Safe to call twice."""
    global _installed
    BUFFER.add_secret(token)
    if env:
        BUFFER.add_env(env)
    with _install_lock:
        if _installed:
            return BUFFER
        _installed = True
    LOGGER.setLevel(logging.INFO)
    LOGGER.addHandler(_BufferHandler(BUFFER))
    # with the stderr copy on, the default hooks' traceback already lands in the buffer; do not log it twice
    teed = capture_stderr and sys.stderr is not None
    previous_hook = sys.excepthook

    def excepthook(kind, value, tb):
        if not teed:
            LOGGER.error("uncaught exception", exc_info=(kind, value, tb))
        previous_hook(kind, value, tb)

    sys.excepthook = excepthook
    previous_thread_hook = threading.excepthook

    def thread_hook(args):
        if not teed:
            LOGGER.error("uncaught exception in thread %s", getattr(args.thread, "name", "?"),
                         exc_info=(args.exc_type, args.exc_value, args.exc_traceback))
        previous_thread_hook(args)

    threading.excepthook = thread_hook
    if capture_stderr and not isinstance(sys.stderr, _StderrTee) and sys.stderr is not None:
        sys.stderr = _StderrTee(sys.stderr, BUFFER)
    return BUFFER
