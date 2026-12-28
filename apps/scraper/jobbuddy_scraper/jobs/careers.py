"""Generic company career pages.

Order of attempts per page: JSON-LD ``JobPosting`` -> links/embeds to common ATS boards
(Greenhouse, Lever, Ashby, Workday, Workable, Pinpoint, Recruitee, SmartRecruiters, Teamtailor) -> heuristic job links on the page.
The pages are fetched with Scrapy when it is installed (see crawler.py), otherwise with the urllib fetcher.
"""

import hashlib
import logging
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urljoin, urlsplit

from bs4 import BeautifulSoup

from .. import crawler
from ..http import HttpError, RateLimited
from ..normalize import (clean_text, domain_of, extract_jsonld_postings, job_from_jsonld,
                         make_job)
from .sites import matches_words

log = logging.getLogger("jobbuddy_scraper.careers")

# ---- SELECTORS / patterns: the only place that knows career-page markup ----------
ATS_HOSTS = {
    "greenhouse": re.compile(r"(^|\.)greenhouse\.io$"),
    "lever": re.compile(r"(^|\.)lever\.co$"),
    "ashby": re.compile(r"(^|\.)ashbyhq\.com$"),
    "workday": re.compile(r"(^|\.)myworkdayjobs\.com$"),
    "workable": re.compile(r"(^|\.)workable\.com$"),
    "pinpoint": re.compile(r"(^|\.)pinpointhq\.com$"),
    "recruitee": re.compile(r"(^|\.)recruitee\.com$"),
    "smartrecruiters": re.compile(r"^(?!.*\bwinstonchat\.)(.*\.)?smartrecruiters\.com$"),  # winstonchat: a chat widget
    "teamtailor": re.compile(r"(^|\.)teamtailor\.com$"),
}
JOBISH_PATH = re.compile(r"/(jobs?|careers?|positions?|openings?|vacanc\w*|roles?|opportunit\w+)(/|$)", re.I)
# one posting, also on another site (Keka and other HR systems): /jobdetails/123, /job_details/123, /jobDetail?id=123
POSTING_PATH = re.compile(r"/job[-_]?((details?|openings?|postings?|descriptions?)/[^/?]*\d"
                          r"|details?/?\?([^#]*&)?(job_?)?id=)", re.I)
NUMBERED_JOB = re.compile(r"/jobs?/\d{4,}[a-z]?/?$", re.I)
TITLE_WORDS = re.compile(
    r"\b(engineer|developer|designer|manager|analyst|scientist|architect|lead|intern|"
    r"specialist|consultant|recruiter|writer|marketer|administrator|devops|qa|sde)\b", re.I)
NAV_TEXT = re.compile(r"^(careers?|jobs?|view (all )?(jobs|openings|roles)|open (roles|positions)|apply( now)?|"
                      r"learn more|see all|home|back|read more|all jobs|join us|"
                      r"search jobs)$", re.I)
JOBS_LINK_TEXT = re.compile(r"^(view |see |browse |explore )?(all |current |our )?"
                            r"(open )?(jobs|openings|positions|roles|vacancies|job openings|opportunities)( here)?$", re.I)
JOBS_LINK_PATH = re.compile(r"/(jobs|all-?jobs|openings|open-positions|positions|vacancies|job-openings)/?$", re.I)
# a posting's button; the title is elsewhere in its card (Darwinbox)
BUTTON_TEXT = re.compile(r"^((view|see|read|learn|know|show)( (and|&) apply| more| (full )?(job|role|position|details?)"
                         r"( details?)?)?|apply( (here|now|online))?|more( (info|details?))?|details?)\W*$", re.I)
CARD_TITLE_CLASS = re.compile(r"^(job|position|role|opening)[-_]?(title|name)$", re.I)
MAX_PAGES = 25
WORKERS = 4
BUDGET_SECONDS = 45
# the API's background scan asks for one site at a time: a dead one must not hold the others up
SINGLE_PAGE_BUDGET_SECONDS = 20
SINGLE_PAGE_TIMEOUT_SECONDS = 10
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


def _posting_title(link):
    """A posting's link is often a whole card (title, place, team): its title is the first line. When the link is only
    a button, the title is in the card around it, which holds no other posting."""
    text = clean_text(next(link.stripped_strings, ""))
    if text and not BUTTON_TEXT.match(text):
        return text
    for box in list(link.parents)[:6]:
        if len({a["href"] for a in box.find_all("a", href=POSTING_PATH)}) > 1:
            break
        title = box.find(class_=CARD_TITLE_CLASS) or box.find(re.compile(r"^h[1-6]$"))
        if title:
            return clean_text(title.get_text())
    return None


def _label(link, soup):
    """The text a screen reader gives a link that has none of its own (Oracle's job tiles)."""
    ref = soup.find(id=link["aria-labelledby"]) if link.get("aria-labelledby") else None
    return clean_text(next(ref.stripped_strings, "") if ref else link.get("aria-label"))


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
        return [j for j in jobs if matches_words(j, keywords)]

    # 2. ATS links / embeds: returned as jobs that point at the board
    for el in soup.select(EMBEDS):
        raw = el.get("href") or el.get("src") or ""
        url = urljoin(page_url, raw)
        name = ats_name(url)
        if not name:
            continue
        text = clean_text(el.get_text(" ")) if el.name == "a" else None
        is_posting = bool(text) and not NAV_TEXT.match(text) and len(text.split()) <= 12 \
            and (TITLE_WORDS.search(text) or re.search(r"/(jobs?|\d{5,}|[0-9a-f-]{20,})", url))
        title = text if is_posting else "Open roles (%s)" % name.title()
        if is_posting and not matches_words({"title": title}, keywords):
            continue
        add(make_job("careers", _hash_id(url), title, url, company=company, company_domain=domain))
    if jobs:
        return jobs

    # 3. heuristic link extraction
    for a in soup.find_all("a", href=True):
        url = urljoin(page_url, a["href"]).split("#")[0]
        parts = urlsplit(url)
        path = parts.path
        posting = POSTING_PATH.search(url)
        if parts.scheme not in ("http", "https") or not (posting or domain_of(url) == domain):
            continue
        text = _posting_title(a) if posting else clean_text(a.get_text(" ")) or _label(a, soup)
        if text and len(text) > 120 and NUMBERED_JOB.search(path):
            text = clean_text(next(a.stripped_strings, ""))  # the whole card is the link: its first line is the title
        if not text or NAV_TEXT.match(text) or len(text) > 120 or len(text.split()) > 14:
            continue
        deeper = posting or JOBISH_PATH.search(path) and len([p for p in path.split("/") if p]) >= 2
        if not (deeper or (TITLE_WORDS.search(text) and JOBISH_PATH.search(path))):
            continue
        job = make_job("careers", _hash_id(url), text, url, company=company, company_domain=domain)
        if matches_words(job, keywords):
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


def read_html(html, page_url, keywords):
    """A career page the caller already has (the phone's own browser opened it): its jobs, and the page's
    "open positions" link when it lists none itself."""
    jobs = parse_page(html, page_url, keywords)
    return jobs, None if jobs else find_jobs_link(html, page_url)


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


def _no_jobs_error(errors, skipped, total, budget):
    """The error to raise when no page gave a job, or None (pages were read and simply had no openings)."""
    rate = next((e for e in errors if isinstance(e, RateLimited)), None)
    if rate:
        return rate
    if errors and len(errors) + skipped >= total:
        return errors[0]
    if skipped:
        return HttpError("career pages: the %d s time budget ran out before any posting was found" % budget)
    return None


def _search_scrapy(pages, keywords, budget, robots=True):
    """All pages in one Scrapy crawl. A page without jobs follows its "open positions" link once.

    ``robots=False`` reads them whatever their robots.txt says (the API asks for that for the sites the owner chose)."""
    jobs, seen, second_hop = [], set(), set()

    def on_page(url, html):
        found = parse_page(html, url, keywords)
        for job in found:
            if job["url"] not in seen:
                seen.add(job["url"])
                jobs.append(job)
        if found or url in second_hop:
            return []
        link = find_jobs_link(html, url)
        if not link:
            return []
        second_hop.add(link)
        return [(link, 10)]

    # two requests per page at most (the page and its jobs link)
    result = crawler.crawl(pages, on_page, max_pages=len(pages) * 2, budget=budget, robots=robots, per_site_delay=0.5,
                           page_timeout=SINGLE_PAGE_TIMEOUT_SECONDS if len(pages) == 1 else None)
    log.info("career pages (Scrapy): %d pages, %d jobs; %s", len(pages), len(jobs), result.summary())
    for error in result.errors[:3]:
        log.info("  %s", error)
    if not jobs:
        errors = ([result.rate_limited] if result.rate_limited else []) + result.errors
        unread = len(pages) - result.pages_ok - len(result.errors) if result.timed_out else 0
        error = _no_jobs_error(errors, max(0, unread), len(pages), budget)
        if error:
            raise error
        if not result.pages_ok:  # nothing was read, which is not the same as "no openings"
            raise HttpError("robots.txt does not allow reading this page" if result.robots_blocked
                            else "the page gave no readable HTML")
    return jobs


def search(fetcher, params, budget=None, workers=WORKERS):
    """Read the career pages in parallel (one request at a time per host), within a time budget."""
    pages = list(dict.fromkeys(params.get("careerPages") or []))[:MAX_PAGES]
    if budget is None:
        budget = BUDGET_SECONDS if len(pages) > 1 else SINGLE_PAGE_BUDGET_SECONDS
    if crawler.use_scrapy(fetcher):
        found = _search_scrapy(pages, params.get("keywords"), budget, robots=not params.get("ignoreRobots"))
        return found[: params["limit"]]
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
        error = _no_jobs_error(errors, skipped, len(pages), budget)
        if error:
            raise error
    return jobs[: params["limit"]]
