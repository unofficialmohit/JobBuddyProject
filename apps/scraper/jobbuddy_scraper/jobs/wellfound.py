"""Wellfound public job listing pages (no login).

The role pages are server-rendered Next.js pages: the listing data is embedded as JSON in
``__NEXT_DATA__``. We read that first, then JSON-LD, then plain links. Wellfound sits
behind bot protection: a refusal (403) or a challenge page is reported as "blocked", never as zero results.
"""

import json
import re
import time
from urllib.parse import urljoin

from bs4 import BeautifulSoup

from ..http import Blocked, HttpError, RateLimited
from ..normalize import (clean_text, extract_jsonld_postings, html_to_text,
                         job_from_jsonld, make_job, parse_date, slugify)

# ---- SELECTORS: the only place that knows Wellfound's markup ---------------------
BASE = "https://wellfound.com"
NEXT_DATA = "script#__NEXT_DATA__"
JOB_LINK = "a[href*='/jobs/']"
JOB_HREF = re.compile(r"/jobs/(\d+)-([a-z0-9-]+)")
COMPANY_LINK = "a[href*='/company/']"
# ---------------------------------------------------------------------------------


# Wellfound only serves listing pages for its own role slugs; an unknown slug is redirected to a
# generic location page with no jobs. Map what the user searches for onto the slugs that exist.
ROLES = [
    (r"react native|android|ios|flutter|mobile|kotlin|swift", "mobile-engineer"),
    (r"full[ -]?stack|mern|mean", "full-stack-engineer"),
    (r"front[ -]?end|react|angular|vue|\bui\b|javascript|typescript", "frontend-engineer"),
    (r"back[ -]?end|node|java\b|python|golang|\bgo\b|django|spring|\.net|php|ruby", "backend-engineer"),
    (r"devops|sre|cloud|kubernetes|aws|infrastructure", "devops-engineer"),
    (r"data scien", "data-scientist"),
    (r"machine learning|\bml\b|\bai\b|llm", "machine-learning-engineer"),
    (r"data engineer|analytics|etl", "data-engineer"),
    (r"product manag", "product-manager"),
    (r"product design|ux", "product-designer"),
    (r"design", "designer"),
    (r"\bqa\b|quality|test", "qa-engineer"),
]
DEFAULT_ROLE = "software-engineer"
# listing pages carry no description: the top results are opened one by one (JSON-LD on the job page)
DETAIL_PAGES = 30
DETAIL_BUDGET_SECONDS = 40
MAX_ROLES = 2
CHALLENGE = re.compile(r"turnstile|captcha|datadome|just a moment|challenge-platform", re.I)


def roles_for(keywords):
    text = " ".join(keywords or []).lower()
    found = []
    for pattern, slug in ROLES:
        if re.search(pattern, text) and slug not in found:
            found.append(slug)
    return (found or [DEFAULT_ROLE])[:MAX_ROLES]


def build_url(role, location, remote):
    if remote:
        return "%s/role/r/%s" % (BASE, role)
    if location:
        return "%s/role/l/%s/%s" % (BASE, role, slugify(location))
    return "%s/role/%s" % (BASE, role)


def _resolve(node, index):
    if isinstance(node, dict) and "__ref" in node:
        return index.get(node["__ref"], {})
    return node if isinstance(node, dict) else {}


def _from_next_data(data, now):
    """Walk the JSON for job-like dicts (title + numeric id + slug)."""
    index = {}

    def collect(node):
        if isinstance(node, dict):
            for key, val in node.items():
                if isinstance(key, str) and ":" in key and isinstance(val, dict):
                    index[key] = val
                collect(val)
        elif isinstance(node, list):
            for item in node:
                collect(item)

    collect(data)
    # a listing does not name its company; the company lists its listings
    company_of = {}
    for node in index.values():
        if node.get("name") and isinstance(node.get("highlightedJobListings"), list):
            for ref in node["highlightedJobListings"]:
                key = ref.get("__ref", "") if isinstance(ref, dict) else ""
                company_of[key.rsplit(":", 1)[-1]] = node["name"]
    jobs, seen = [], set()

    def walk(node):
        if isinstance(node, dict):
            title, jid = node.get("title"), node.get("id")
            if title and jid and (node.get("slug") or node.get("jobType") or node.get("remote") is not None) \
                    and str(jid).isdigit() and str(jid) not in seen:
                seen.add(str(jid))
                company = _resolve(node.get("startup") or node.get("company"), index)
                loc = node.get("locationNames") or node.get("location")
                if isinstance(loc, list):
                    loc = ", ".join(str(x) for x in loc)
                slug = node.get("slug") or ""
                url = "%s/jobs/%s-%s" % (BASE, jid, slug) if slug else "%s/jobs/%s" % (BASE, jid)
                comp_name = company.get("name") or node.get("companyName") or company_of.get(str(jid))
                jobs.append(make_job(
                    "wellfound", jid, title, url,
                    company=comp_name,
                    company_domain=None,
                    location=loc if isinstance(loc, str) else None,
                    remote=node.get("remote") if isinstance(node.get("remote"), bool) else None,
                    description=html_to_text(node.get("description")),
                    posted_at=parse_date(node.get("liveStartAt") or node.get("postedAt")
                                         or node.get("datePosted"), now),
                    salary=node.get("compensation") if isinstance(node.get("compensation"), str) else None,
                ))
            for val in node.values():
                walk(val)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    walk(data)
    return jobs


def _from_links(soup):
    jobs, seen = [], set()
    for a in soup.select(JOB_LINK):
        m = JOB_HREF.search(a.get("href", ""))
        if not m or m.group(1) in seen:
            continue
        title = clean_text(a.get_text()) or m.group(2).replace("-", " ").title()
        company = None
        node = a
        for _ in range(4):
            node = node.parent
            if node is None:
                break
            comp = node.select_one(COMPANY_LINK)
            if comp:
                company = clean_text(comp.get_text())
                break
        seen.add(m.group(1))
        jobs.append(make_job("wellfound", m.group(1), title,
                             urljoin(BASE, a["href"]).split("?")[0], company=company))
    return jobs


def parse_listing(html, now=None):
    """Jobs found in a listing page. Raises ``Blocked`` for a bot-protection page (no page data at all)."""
    soup = BeautifulSoup(html, "html.parser")
    tag = soup.select_one(NEXT_DATA)
    if tag:
        try:
            jobs = _from_next_data(json.loads(tag.string or tag.get_text()), now)
            if jobs:
                return jobs
        except ValueError:
            pass
    ld = [j for j in (job_from_jsonld("wellfound", p, BASE) for p in extract_jsonld_postings(soup)) if j]
    if ld:
        return ld
    jobs = _from_links(soup)
    if not jobs and not tag and CHALLENGE.search(html):
        raise Blocked("blocked by Wellfound's bot protection (challenge page)")
    return jobs


def parse_job_page(html, url):
    """The job's own page: its JSON-LD posting (description, company, salary, date), or None."""
    soup = BeautifulSoup(html, "html.parser")
    for posting in extract_jsonld_postings(soup):
        job = job_from_jsonld("wellfound", posting, url)
        if job:
            return job
    return None


def add_details(fetcher, jobs, limit=DETAIL_PAGES, budget=DETAIL_BUDGET_SECONDS, clock=time.monotonic):
    """Fills description (and missing company, website, salary, date) from the top jobs' own pages.
    Stops at the first refusal or when the time budget runs out; jobs not reached keep what the listing had."""
    deadline = clock() + budget
    for job in [j for j in jobs if not j.get("description")][:limit]:
        if clock() >= deadline:
            break
        try:
            detail = parse_job_page(fetcher.get(job["url"]), job["url"])
        except (Blocked, RateLimited):
            break
        except HttpError:
            continue
        if not detail:
            continue
        for key in ("description", "company", "companyDomain", "salary", "postedAt", "location"):
            if detail.get(key) and not job.get(key):
                job[key] = detail[key]
    return jobs


def _rank(jobs, keywords):
    words = [k.lower() for k in keywords or [] if k]
    return sorted(jobs, key=lambda j: 0 if any(w in (j["title"] or "").lower() for w in words) else 1)


def search(fetcher, params):
    keywords = params.get("keywords") or []
    location = params.get("location")
    jobs, seen, blocked, failed = [], set(), None, None
    for role in roles_for(keywords):
        url = build_url(role, location, params.get("remote"))
        try:
            batch = parse_listing(fetcher.get(url))
        except Blocked as exc:
            blocked = blocked or exc
            break
        except RateLimited:
            raise
        except HttpError as exc:  # one role page missing must not drop the others
            failed = failed or exc
            continue
        if not batch and location and not params.get("remote"):  # no page for that city: the role overall
            try:
                batch = parse_listing(fetcher.get(build_url(role, None, False)))
            except Blocked as exc:
                blocked = blocked or exc
                break
        for job in batch:
            if job["externalId"] not in seen:
                seen.add(job["externalId"])
                jobs.append(job)
    if not jobs and blocked:
        raise blocked
    if not jobs and failed:
        raise failed
    return add_details(fetcher, _rank(jobs, keywords)[: params["limit"]])
