"""Shared reader for job sites that only publish HTML listings (Built In, Job Bank, Jobberman, BrighterMonday).

Each site module gives the listing pages to read and a parser for their job cards. This module reads the pages
(with Scrapy where it runs, see crawler.read_pages), keeps the cards that match the user's keywords, then opens
a few of those jobs' own pages for the full text, salary and date (their schema.org JobPosting data).
"""

import logging
import re

from bs4 import BeautifulSoup

from .. import crawler
from ..http import HttpError
from ..normalize import extract_jsonld_postings, job_from_jsonld

log = logging.getLogger("jobbuddy_scraper.sites")

DETAIL_PAGES = 15  # job pages opened per source per refresh
BUDGET_SECONDS = 40


def search_listings(fetcher, params, source, listing_urls, parse_listing, read_job_page=None,
                    detail_pages=DETAIL_PAGES, budget=BUDGET_SECONDS):
    """Read ``listing_urls``; ``parse_listing(html, url)`` returns job dicts (``make_job`` shape) from one page.

    ``read_job_page(job, html, url)`` completes a job from its own page; the default reads its JSON-LD JobPosting.

    With ``params["remoteOnly"]`` the listing pages are the site's own remote listings, so every job on them is remote.

    Returns the matching jobs, newest listing order kept. Raises the crawl's error when nothing was read.
    """
    keywords = params.get("keywords") or []
    read_job_page = read_job_page or (lambda job, html, url: fill_from_jsonld(job, html, url, source))
    jobs, opened = {}, set()
    listings = set(listing_urls)

    def on_page(url, html):
        if url not in listings and url in jobs:
            read_job_page(jobs[url], html, url)
            return []
        follow = []
        for job in parse_listing(html, url):
            if job["url"] in jobs or not matches_words(job, keywords):
                continue
            if params.get("remoteOnly"):  # a card does not always say it
                job["remote"] = True
            jobs[job["url"]] = job
            if len(opened) < detail_pages:
                opened.add(job["url"])
                follow.append((job["url"], 1))
        return follow

    seeds = [(u, 10) for u in listing_urls]
    result = crawler.read_pages(fetcher, seeds, on_page, max_pages=len(seeds) + detail_pages, budget=budget)
    log.info("%s: %d listing pages, %d matching jobs; %s", source, len(seeds), len(jobs), result.summary())
    if not jobs and result.pages_ok == 0:
        error = result.last_error
        if error is not None:
            raise error
        if result.robots_blocked:
            raise HttpError("%s: robots.txt does not allow its listing pages" % source)
    return list(jobs.values())[: params.get("limit") or 50]


def fill_from_jsonld(job, html, url, source):
    """Complete a card from its own page: JSON-LD description, salary, date and location where the card had none."""
    postings = extract_jsonld_postings(BeautifulSoup(html, "html.parser"))
    if not postings:
        return
    full = job_from_jsonld(source, postings[0], url, default_company=job.get("company"))
    if not full:
        return
    for key in ("description", "salary", "postedAt", "location", "companyDomain"):
        if full.get(key) and (key == "description" or not job.get(key)):
            job[key] = full[key]
    if full.get("remote") and job.get("remote") is not True:
        job["remote"] = True


# role words a listing card may phrase differently ("React Developer" vs "React Software Engineer")
ROLE_WORDS = {"developer", "developers", "engineer", "engineers", "engineering", "development", "dev", "senior",
              "junior", "mid", "lead", "intern", "internship", "remote", "job", "jobs", "role", "specialist"}


def matches_words(job, keywords):
    """True when some keyword's distinctive words all appear in the card (any order), e.g. "react developer" ~
    "Full-Stack React Software Engineer". Category listings have no search behind them, so the exact-phrase match
    the search sources use would drop most of the right jobs."""
    if not keywords:
        return True
    hay = " %s " % _words((job.get("title") or "") + " " + (job.get("description") or ""))
    for keyword in keywords:
        words = _words(keyword).split()
        distinctive = [w for w in words if w not in ROLE_WORDS] or words
        if distinctive and all(" %s " % w in hay for w in distinctive):
            return True
    return False


def _words(text):
    text = re.sub(r"[^a-z0-9+#]+", " ", (text or "").lower())
    return re.sub(r"\b(front|back|full) (end|stack)\b", r"\1\2", text).strip()


CATEGORY_WORDS = (
    ("dev", r"engineer|developer|devops|\bsre\b|front.?end|back.?end|full.?stack|software|mobile|android|ios\b|"
            r"\bqa\b|tester|programmer|architect|react|node|python|java\b|golang|typescript|php|\.net"),
    ("data", r"\bdata\b|analyst|analytics|machine learning|\bml\b|\bai\b|scientist|\bbi\b"),
    ("design", r"design|\bux\b|\bui\b"),
    ("product", r"product manager|product owner|product lead"),
)


def categories(keywords):
    """Broad job families the keywords point at, most specific first (dev, data, design, product)."""
    text = " ".join(keywords or []).lower()
    return [name for name, pattern in CATEGORY_WORDS if re.search(pattern, text)]
