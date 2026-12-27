"""Polite HTTP fetcher (urllib; ``crawler.ScrapyFetcher`` is the same one with Scrapy doing the requests).

* one request at a time per host, at least ``min_gap`` seconds between requests
  to the same host
* normal browser User-Agent, 15 s timeout, gzip support, 2 MB body cap
* HTTP 429 raises ``RateLimited`` so the caller can stop that source for the run
* HTTP 403/406 raises ``Blocked`` (bot protection), which sources report as such rather than as zero results
"""

import threading
import time
import urllib.error
import urllib.request
import zlib
from email.message import Message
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


def request_headers(headers, binary):
    """The headers of one request: the browser-like defaults, then the caller's own."""
    return {
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Accept-Encoding": "identity" if binary else "gzip",
        **(headers or {}),
    }


def status_error(status, host):
    """The error for an HTTP status of 400 or more."""
    if status == 429:
        return RateLimited("HTTP 429 from %s" % host, 429, host)
    if status in (403, 406):
        return Blocked("HTTP %d from %s (blocked by bot protection)" % (status, host), status, host)
    return HttpError("HTTP %d from %s" % (status, host), status, host)


def body_text(raw, content_encoding, content_type, host):
    """A response body as text: gzip undone (at most MAX_BYTES of it), in the declared charset or UTF-8."""
    if (content_encoding or "").lower() == "gzip":
        try:
            raw = zlib.decompressobj(31).decompress(raw, MAX_BYTES)  # also reads a body cut off at MAX_BYTES
        except zlib.error as exc:
            raise HttpError("Unreadable gzip body from %s: %s" % (host, exc), None, host)
    header = Message()
    header["Content-Type"] = content_type or ""
    try:
        return raw.decode(header.get_content_charset() or "utf-8", "replace")
    except LookupError:
        return raw.decode("utf-8", "replace")


class Fetcher:
    # the network fetcher; multi-page crawls may hand its work to Scrapy (see crawler.use_scrapy)
    real_network = True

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
        req = urllib.request.Request(url, headers=request_headers(headers, binary))
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                raw = resp.read(MAX_BYTES + 1)[:MAX_BYTES]
                if binary:
                    return raw
                encoding, content_type = resp.headers.get("Content-Encoding"), resp.headers.get("Content-Type")
        except urllib.error.HTTPError as exc:
            exc.close()  # an error response holds an open body; close it rather than leave it to the GC
            raise status_error(exc.code, host)
        except (urllib.error.URLError, OSError, ValueError) as exc:
            reason = getattr(exc, "reason", exc)
            raise HttpError("Network error from %s: %s" % (host, reason), None, host)
        return body_text(raw, encoding, content_type, host)
