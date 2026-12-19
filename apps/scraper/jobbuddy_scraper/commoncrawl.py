"""Pages of a company site as archived by Common Crawl: an extra source that never touches the site.

Looks up the latest collection, asks its index for archived HTML pages of the domain, ranks them,
and reads the top few straight from the archive with byte-range requests. Time-boxed; any error
just ends the source.
"""

import gzip
import json
import logging
import time
from urllib.parse import quote, urlsplit

from .http import HttpError

log = logging.getLogger("jobbuddy_scraper.commoncrawl")

# ---- RULES: tweak here -----------------------------------------------------------
COLLINFO_URL = "https://index.commoncrawl.org/collinfo.json"
DATA_URL = "https://data.commoncrawl.org/"
INDEX_LIMIT = 60       # index rows requested
MAX_PAGES = 10         # archived pages read
TIME_BUDGET = 20.0     # seconds for the whole source
# ---------------------------------------------------------------------------------


def _index_rows(text):
    rows = []
    for line in text.splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict) and row.get("url") and row.get("filename"):
            rows.append(row)
    return rows


def _record_html(blob):
    """HTML body of one WARC record (a single gzip member holding WARC + HTTP headers + body)."""
    try:
        record = gzip.decompress(blob)
    except (OSError, EOFError):
        return None
    parts = record.split(b"\r\n\r\n", 2)
    if len(parts) < 3:
        return None
    http_headers, body = parts[1].lower(), parts[2]
    if b"content-encoding: gzip" in http_headers:
        try:
            body = gzip.decompress(body)
        except (OSError, EOFError):
            return None
    return body.decode("utf-8", "replace")


def fetch_pages(fetcher, domain, useful, clock=time.monotonic):
    """Return ``[(url, html)]`` for the best-ranked archived pages of ``domain``.

    ``useful(url)`` says whether a URL looks like a contact/about/careers page (ranked first, then
    shallower paths first).
    """
    deadline = clock() + TIME_BUDGET
    pages = []
    try:
        collections = json.loads(fetcher.get(COLLINFO_URL))
        api = collections[0]["cdx-api"]
        if clock() > deadline:
            return pages
        query = "%s?url=%s&output=json&limit=%d&fl=url,filename,offset,length&filter=status:200&filter=mime:text/html" % (
            api, quote("*." + domain), INDEX_LIMIT)
        rows = _index_rows(fetcher.get(query))
        seen, ranked = set(), []
        for row in rows:
            if row["url"] in seen:
                continue
            seen.add(row["url"])
            depth = len([p for p in urlsplit(row["url"]).path.split("/") if p])
            ranked.append((0 if useful(row["url"]) else 1, depth, row["url"], row))
        ranked.sort(key=lambda r: r[:3])
        for _, _, url, row in ranked[:MAX_PAGES]:
            if clock() > deadline:
                break
            try:
                start, length = int(row["offset"]), int(row["length"])
            except (KeyError, ValueError):
                continue
            blob = fetcher.get_bytes(DATA_URL + row["filename"],
                                     {"Range": "bytes=%d-%d" % (start, start + length - 1)})
            html = _record_html(blob)
            if html:
                pages.append((url, html))
    except (HttpError, ValueError, KeyError, IndexError, TypeError) as exc:
        log.info("Common Crawl source ended: %s", exc.__class__.__name__)
    return pages
