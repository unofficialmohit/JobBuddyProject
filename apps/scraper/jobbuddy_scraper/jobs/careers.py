"""Generic company career pages.

Order of attempts per page: JSON-LD ``JobPosting`` -> links/embeds to common ATS boards
(Greenhouse, Lever, Ashby, Workday) -> heuristic job links on the page.
"""

import hashlib
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urljoin, urlsplit

from bs4 import BeautifulSoup

from ..http import HttpError, RateLimited
from ..normalize import (clean_text, domain_of, extract_jsonld_postings, job_from_jsonld,
                         make_job, matches_keywords)

# ---- SELECTORS / patterns: the only place that knows career-page markup ----------
ATS_HOSTS = {
    "greenhouse": re.compile(r"(^|\.)greenhouse\.io$"),
    "lever": re.compile(r"(^|\.)lever\.co$"),
    "ashby": re.compile(r"(^|\.)ashbyhq\.com$"),
    "workday": re.compile(r"(^|\.)myworkdayjobs\.com$"),
}
JOBISH_PATH = re.compile(r"/(jobs?|careers?|positions?|openings?|vacanc\w*|roles?|opportunit\w+)(/|$)", re.I)
TITLE_WORDS = re.compile(
    r"\b(engineer|developer|designer|manager|analyst|scientist|architect|lead|intern|"
    r"specialist|consultant|recruiter|writer|marketer|administrator|devops|qa|sde)\b", re.I)
NAV_TEXT = re.compile(r"^(careers?|jobs?|view (all )?(jobs|openings|roles)|open (roles|positions)|apply( now)?|"
                      r"learn more|see all|home|back|read more|all jobs|join us|"
                      r"search jobs)$", re.I)
JOBS_LINK_TEXT = re.compile(r"^(view |see |browse |explore )?(all |current |our )?"
                            r"(open )?(jobs|openings|positions|roles|vacancies|job openings|opportunities)( here)?$", re.I)
JOBS_LINK_PATH = re.compile(r"/(jobs|openings|open-positions|positions|vacancies|job-openings)/?$", re.I)
MAX_PAGES = 25
WORKERS = 4
BUDGET_SECONDS = 45
EMBEDS = "iframe[src], script[src], a[href]"
# ---------------------------------------------------------------------------------


def ats_name(url):
    host = (urlsplit(url).hostname or "").lower()
    for name, pattern in ATS_HOSTS.items():
        if pattern.search(host):
            return name
    return None


def _company_name(soup, domain):
    meta = soup.find("meta", property="og:site_name")
    if meta and meta.get("content"):
        return clean_text(meta["content"])
    title = soup.title.get_text() if soup.title else ""
    for part in re.split(r"\s[\|\-–—]\s", title):
        part = clean_text(part)
        if part and not re.search(r"careers?|jobs?|openings", part, re.I):
            return part
    return (domain or "").split(".")[0].title() or None


def _hash_id(url):
    return hashlib.sha1(url.encode("utf-8")).hexdigest()[:12]


def parse_page(html, page_url, keywords=None):
    soup = BeautifulSoup(html, "html.parser")
    domain = domain_of(page_url)
    company = _company_name(soup, domain)
    jobs, seen_urls = [], set()

    def add(job):
        if job and job["url"] not in seen_urls:
            seen_urls.add(job["url"])
            jobs.append(job)

    # 1. JSON-LD JobPosting
    for posting in extract_jsonld_postings(soup):
        add(job_from_jsonld("careers", posting, page_url, company, domain))
    if jobs:
        return [j for j in jobs if matches_keywords(j, keywords)]

    # 2. ATS links / embeds: returned as jobs that point at the board
    for el in soup.select(EMBEDS):
        raw = el.get("href") or el.get("src") or ""
        url = urljoin(page_url, raw)
        name = ats_name(url)
        if not name:
            continue
        text = clean_text(el.get_text()) if el.name == "a" else None
        is_posting = bool(text) and not NAV_TEXT.match(text) and len(text.split()) <= 12 \
            and (TITLE_WORDS.search(text) or re.search(r"/(jobs?|\d{5,}|[0-9a-f-]{20,})", url))
        title = text if is_posting else "Open roles (%s)" % name.title()
        if is_posting and not matches_keywords({"title": title}, keywords):
            continue
        add(make_job("careers", _hash_id(url), title, url, company=company, company_domain=domain))
    if jobs:
        return jobs

    # 3. heuristic link extraction
    for a in soup.find_all("a", href=True):
        text = clean_text(a.get_text())
        if not text or NAV_TEXT.match(text) or len(text) > 120 or len(text.split()) > 14:
            continue
        url = urljoin(page_url, a["href"]).split("#")[0]
        parts = urlsplit(url)
        if parts.scheme not in ("http", "https") or domain_of(url) != domain:
            continue
        path = parts.path
        deeper = JOBISH_PATH.search(path) and len([p for p in path.split("/") if p]) >= 2
        if not (deeper or (TITLE_WORDS.search(text) and JOBISH_PATH.search(path))):
            continue
        job = make_job("careers", _hash_id(url), text, url, company=company, company_domain=domain)
        if matches_keywords(job, keywords):
            add(job)
    return jobs


def find_jobs_link(html, page_url):
    """The one obvious "all jobs / open positions" link of a careers landing page, or None."""
    soup = BeautifulSoup(html, "html.parser")
    base = domain_of(page_url)
    for a in soup.find_all("a", href=True):
        text = clean_text(a.get_text()) or ""
        url = urljoin(page_url, a["href"]).split("#")[0]
        parts = urlsplit(url)
        if parts.scheme not in ("http", "https") or url.rstrip("/") == page_url.rstrip("/"):
            continue
        if domain_of(url) != base and not ats_name(url):
            continue
        if JOBS_LINK_TEXT.match(text) or (JOBS_LINK_PATH.search(parts.path) and len(text.split()) <= 6):
            return url
    return None


def _read_page(fetcher, page_url, keywords):
    html = fetcher.get(page_url)
    jobs = parse_page(html, page_url, keywords)
    if jobs:
        return jobs
    link = find_jobs_link(html, page_url)
    if link:
        try:
            return parse_page(fetcher.get(link), link, keywords)
        except RateLimited:
            raise
        except HttpError:
            return []
    return []


def search(fetcher, params, budget=None, workers=WORKERS):
    """Read the career pages in parallel (one request at a time per host), within a time budget."""
    pages = list(dict.fromkeys(params.get("careerPages") or []))[:MAX_PAGES]
    budget = BUDGET_SECONDS if budget is None else budget
    deadline = time.monotonic() + budget
    stop = threading.Event()
    errors = []

    def work(page_url):
        if stop.is_set() or time.monotonic() > deadline:
            return None
        try:
            return _read_page(fetcher, page_url, params.get("keywords"))
        except RateLimited as exc:
            stop.set()
            errors.append(exc)
        except Exception as exc:  # a dead page must not kill the others
            errors.append(exc)
        return []

    jobs, seen, skipped = [], set(), 0
    with ThreadPoolExecutor(max_workers=max(1, min(workers, len(pages) or 1))) as pool:
        for found in pool.map(work, pages):
            if found is None:
                skipped += 1
                continue
            for job in found:
                if job["url"] not in seen:
                    seen.add(job["url"])
                    jobs.append(job)
    if not jobs:
        rate = next((e for e in errors if isinstance(e, RateLimited)), None)
        if rate:
            raise rate
        if errors and len(errors) + skipped >= len(pages):
            raise errors[0]
        if skipped:
            raise HttpError("career pages: the %d s time budget ran out before any posting was found" % budget)
    return jobs[: params["limit"]]
