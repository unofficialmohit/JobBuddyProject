"""Built In (builtin.com): US tech jobs.

robots.txt forbids its search URLs (``/jobs?search=``) but allows the category listings (``/jobs/dev-engineering``,
``/jobs/remote/dev-engineering``) and the job pages (``/job/<slug>/<id>``), so those are what is read.
"""

import re
from urllib.parse import urljoin

from bs4 import BeautifulSoup

from ..normalize import clean_text, make_job, parse_date
from . import sites

BASE = "https://builtin.com"
CATEGORY_PATHS = {"dev": "dev-engineering", "data": "data-analytics", "design": "design-ux", "product": "product"}
LISTING_PAGES = 2


def listing_urls(params):
    paths = [CATEGORY_PATHS[c] for c in sites.categories(params.get("keywords"))][:2] or ["dev-engineering"]
    prefix = "/jobs/remote/" if params.get("remote") else "/jobs/"
    urls = []
    for path in paths:
        first = BASE + prefix + path
        urls += [first] + ["%s?page=%d" % (first, n) for n in range(2, LISTING_PAGES + 1)]
    return urls


def _icon_text(card, icon):
    """Text beside a Font Awesome icon: the icon sits in its own box, the text in the box around it."""
    node = card.select_one("i.%s" % icon)
    for _ in range(3):
        node = node.parent if node is not None else None
        text = clean_text(node.get_text(" ")) if node is not None else None
        if text:
            return text
    return None


def parse_listing(html, page_url):
    jobs = []
    for card in BeautifulSoup(html, "html.parser").select('[data-id="job-card"]'):
        link = card.select_one('a[data-id="job-card-title"]')
        if not link:
            continue
        href = link.get("href") or link.get("data-alias") or ""
        url = urljoin(BASE, href.split("?")[0])
        if "/job/" not in url:
            continue
        ident = re.search(r"/(\d+)$", url)
        company = card.select_one('[data-id="company-title"]')
        mode = (_icon_text(card, "fa-house-building") or "").lower()
        summary = card.select_one(".fs-sm")
        jobs.append(make_job(
            "builtin", ident.group(1) if ident else url, link.get_text(" "), url,
            company=company.get_text(" ") if company else None,
            location=_icon_text(card, "fa-location-dot"),
            remote=True if "remote" in mode else None,
            description=clean_text(summary.get_text(" ")) if summary else None,
            posted_at=parse_date(_icon_text(card, "fa-clock")),
        ))
    return jobs


def search(fetcher, params):
    return sites.search_listings(fetcher, params, "builtin", listing_urls(params), parse_listing)
