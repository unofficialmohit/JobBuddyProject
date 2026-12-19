"""LinkedIn public guest job search (no login).

Uses the logged-out search fragment that the public jobs page loads itself. Only the
first few pages are read, politely. If LinkedIn answers 429 or shows an auth wall,
the source stops for this run.
"""

import re
from urllib.parse import quote, urlsplit

from bs4 import BeautifulSoup

from ..http import HttpError
from ..normalize import clean_text, make_job, parse_date

# ---- SELECTORS: the only place that knows LinkedIn's markup ----------------------
SEARCH_URL = (
    "https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search"
    "?keywords={keywords}&location={location}&start={start}{extra}"
)
PAGE_SIZE = 25
MAX_PAGES = 4
SELECTORS = {
    "card": "div.base-card, li div.job-search-card",
    "title": "h3.base-search-card__title",
    "company": "h4.base-search-card__subtitle",
    "location": "span.job-search-card__location",
    "date": "time",
    "link": "a.base-card__full-link, a[href*='/jobs/view/']",
    "salary": "span.job-search-card__salary-info",
}
URN_ATTR = "data-entity-urn"  # e.g. urn:li:jobPosting:3912345678
REMOTE_FILTER = "&f_WT=2"
# ---------------------------------------------------------------------------------


def _job_id(card, link):
    urn = card.get(URN_ATTR) or ""
    m = re.search(r"(\d{6,})$", urn)
    if m:
        return m.group(1)
    m = re.search(r"(\d{6,})(?:\?|$|/)", urlsplit(link or "").path + "/")
    return m.group(1) if m else None


def parse_search(html, now=None):
    soup = BeautifulSoup(html, "html.parser")
    jobs = []
    for card in soup.select(SELECTORS["card"]):
        title_el = card.select_one(SELECTORS["title"])
        link_el = card.select_one(SELECTORS["link"])
        if not title_el or not link_el:
            continue
        href = link_el.get("href", "")
        job_id = _job_id(card, href)
        if not job_id:
            continue
        company_el = card.select_one(SELECTORS["company"])
        loc_el = card.select_one(SELECTORS["location"])
        date_el = card.select_one(SELECTORS["date"])
        sal_el = card.select_one(SELECTORS["salary"])
        posted = None
        if date_el:
            posted = parse_date(date_el.get("datetime") or date_el.get_text(), now)
        jobs.append(make_job(
            "linkedin", job_id, title_el.get_text(),
            "https://www.linkedin.com/jobs/view/" + job_id,
            company=company_el.get_text() if company_el else None,
            location=loc_el.get_text() if loc_el else None,
            posted_at=posted,
            salary=sal_el.get_text() if sal_el else None,
        ))
    return jobs


def search(fetcher, params):
    keywords = " ".join(params.get("keywords") or [])
    location = params.get("location") or ""
    extra = REMOTE_FILTER if params.get("remote") else ""
    limit = params["limit"]
    jobs, seen = [], set()
    for page in range(MAX_PAGES):
        url = SEARCH_URL.format(
            keywords=quote(keywords), location=quote(location),
            start=page * PAGE_SIZE, extra=extra,
        )
        try:
            html = fetcher.get(url)
        except HttpError:
            if page == 0:
                raise
            break  # a later page failing keeps what we already have
        batch = [j for j in parse_search(html) if j["externalId"] not in seen]
        if not batch:
            break
        for job in batch:
            seen.add(job["externalId"])
            jobs.append(job)
        if len(jobs) >= limit:
            break
    return jobs[:limit]
