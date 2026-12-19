import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
FIXTURES = os.path.join(os.path.dirname(__file__), "fixtures")


def fixture(name):
    with open(os.path.join(FIXTURES, name), encoding="utf-8") as fh:
        return fh.read()


class StubFetcher:
    """Serves canned responses by exact URL, or by prefix for keys ending in "*"; never touches the network."""

    def __init__(self, responses=None, default=None):
        self.responses = responses or {}
        self.default = default
        self.calls = []

    def get(self, url, headers=None):
        from jobbuddy_scraper.http import HttpError
        self.calls.append(url)
        value = self.responses.get(url)
        if value is None:
            for key in sorted(self.responses, key=len, reverse=True):
                if key.endswith("*") and url.startswith(key[:-1]):
                    value = self.responses[key]
                    break
        if value is None:
            value = self.default
        if isinstance(value, Exception):
            raise value
        if value is None:
            raise HttpError("HTTP 404 from stub", 404, "stub")
        return value

    def get_bytes(self, url, headers=None):
        """Ranged archive reads: served from ``responses["<url>|<Range header>"]`` (bytes)."""
        from jobbuddy_scraper.http import HttpError
        key = "%s|%s" % (url, (headers or {}).get("Range", ""))
        self.calls.append(key)
        value = self.responses.get(key)
        if value is None:
            raise HttpError("HTTP 404 from stub", 404, "stub")
        return value


def page_calls(calls):
    """Requests that are pages (not robots.txt or sitemap files)."""
    return [c for c in calls if not c.endswith("/robots.txt") and "sitemap" not in c]
