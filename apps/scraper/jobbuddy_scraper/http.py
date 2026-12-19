"""Polite HTTP fetcher (urllib only).

* one request at a time per host, at least ``min_gap`` seconds between requests
  to the same host
* normal browser User-Agent, 15 s timeout, gzip support, 2 MB body cap
* HTTP 429 raises ``RateLimited`` so the caller can stop that source for the run
* HTTP 403/406 raises ``Blocked`` (bot protection), which sources report as such rather than as zero results
"""

import gzip
import threading
import time
import urllib.error
import urllib.request
from urllib.parse import urlsplit

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
)
MAX_BYTES = 2 * 1024 * 1024


class HttpError(Exception):
    def __init__(self, message, status=None, host=""):
        super().__init__(message)
        self.status = status
        self.host = host


class RateLimited(HttpError):
    pass


class Blocked(HttpError):
    """The site refused a non-browser client (HTTP 403/406 or a challenge page), as opposed to "no results"."""


def host_of(url):
    return (urlsplit(url).hostname or "").lower()


class Fetcher:
    def __init__(self, min_gap=1.5, timeout=15.0, sleep=time.sleep, clock=time.monotonic):
        self.min_gap = min_gap
        self.timeout = timeout
        self._sleep = sleep
        self._clock = clock
        self._guard = threading.Lock()
        self._hosts = {}  # host -> [lock, last_finished_at or None]

    def _slot(self, host):
        with self._guard:
            if host not in self._hosts:
                self._hosts[host] = [threading.Lock(), None]
            return self._hosts[host]

    def get(self, url, headers=None):
        """Return the response body as text. Raises HttpError / RateLimited."""
        return self._polite(url, headers, binary=False)

    def get_bytes(self, url, headers=None):
        """Return the raw response body (no Content-Encoding handling; for ranged archive reads)."""
        return self._polite(url, headers, binary=True)

    def _polite(self, url, headers, binary):
        host = host_of(url)
        if urlsplit(url).scheme not in ("http", "https") or not host:
            raise HttpError("Unsupported URL: %s" % url, host=host)
        slot = self._slot(host)
        with slot[0]:
            if slot[1] is not None:
                wait = self.min_gap - (self._clock() - slot[1])
                if wait > 0:
                    self._sleep(wait)
            try:
                return self._request(url, host, headers, binary)
            finally:
                slot[1] = self._clock()

    def _request(self, url, host, headers, binary=False):
        hdrs = {
            "User-Agent": USER_AGENT,
            "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
            "Accept-Encoding": "identity" if binary else "gzip",
        }
        if headers:
            hdrs.update(headers)
        req = urllib.request.Request(url, headers=hdrs)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                raw = resp.read(MAX_BYTES + 1)[:MAX_BYTES]
                if binary:
                    return raw
                if (resp.headers.get("Content-Encoding") or "").lower() == "gzip":
                    raw = gzip.decompress(raw)
                charset = resp.headers.get_content_charset() or "utf-8"
        except urllib.error.HTTPError as exc:
            exc.close()  # an error response holds an open body; close it rather than leave it to the GC
            if exc.code == 429:
                raise RateLimited("HTTP 429 from %s" % host, 429, host)
            if exc.code in (403, 406):
                raise Blocked("HTTP %d from %s (blocked by bot protection)" % (exc.code, host), exc.code, host)
            raise HttpError("HTTP %d from %s" % (exc.code, host), exc.code, host)
        except (urllib.error.URLError, OSError, ValueError) as exc:
            reason = getattr(exc, "reason", exc)
            raise HttpError("Network error from %s: %s" % (host, reason), None, host)
        try:
            return raw.decode(charset, "replace")
        except LookupError:
            return raw.decode("utf-8", "replace")
