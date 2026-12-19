"""Naukri job search (no login).

Naukri renders its results in the browser from an internal JSON endpoint (``jobapi/v3/search``), and
that endpoint demands a reCAPTCHA token that only a real browser can produce (HTTP 406 "recaptcha
required"); the HTML search page is an empty shell. We still try the JSON endpoint, then the HTML page
(which carries job cards when Naukri serves them), and when both are bot-protected the source reports
"blocked" rather than zero results.
"""

import json
import re
from datetime import datetime, timezone
from urllib.parse import quote, urljoin

from bs4 import BeautifulSoup

from ..http import Blocked, HttpError
from ..normalize import clean_text, html_to_text, make_job, parse_date, slugify

# ---- SELECTORS: the only place that knows Naukri's markup ------------------------
BASE = "https://www.naukri.com"
MAX_PAGES = 3
SELECTORS = {
    "card": "div.srp-jobtuple-wrapper, div.cust-job-tuple, article.jobTuple",
    "title": "a.title",
    "company": "a.comp-name",
    "location": "span.locWdth, span.loc-wrap span, li.location span",
    "experience": "span.expwdth, span.exp-wrap span",
    "salary": "span.sal-wrap span, li.salary span",
    "posted": "span.job-post-day, span.fleft.postedDate",
    "snippet": "span.job-desc, div.job-description",
}
ID_ATTR = "data-job-id"
API = BASE + "/jobapi/v3/search"
API_HEADERS = {"appid": "109", "systemid": "109", "accept": "application/json",
               "clientid": "d3skt0p", "gid": "LOCATION,INDUSTRY,EDUCATION,FAREA_ROLE"}
PAGE_SIZE = 20
NO_RESULTS = re.compile(r"no (matching )?jobs? (found|match)|0 jobs? found|didn.t find any", re.I)
# ---------------------------------------------------------------------------------


def build_url(keywords, location, remote, page):
    kw = slugify(" ".join(keywords)) or "jobs"
    path = "/%s-jobs" % kw
    if location:
        path += "-in-" + slugify(location)
    if page > 1:
        path += "-%d" % page
    return BASE + path + ("?wfhType=2" if remote else "")


def _id_from_url(url):
    m = re.search(r"-(\d{8,})(?:\?|$)", url or "")
    return m.group(1) if m else None


def parse_search(html, now=None):
    soup = BeautifulSoup(html, "html.parser")
    jobs, seen = [], set()
    for card in soup.select(SELECTORS["card"]):
        title_el = card.select_one(SELECTORS["title"])
        if not title_el or not title_el.get("href"):
            continue
        url = urljoin(BASE, title_el["href"]).split("?")[0]
        job_id = card.get(ID_ATTR) or _id_from_url(url)
        if not job_id or job_id in seen:  # wrapper and inner tuple both match "card"
            continue
        seen.add(job_id)
        comp = card.select_one(SELECTORS["company"])
        loc = card.select_one(SELECTORS["location"])
        sal = card.select_one(SELECTORS["salary"])
        posted = card.select_one(SELECTORS["posted"])
        snip = card.select_one(SELECTORS["snippet"])
        salary = clean_text(sal.get_text()) if sal else None
        if salary and re.search(r"not disclosed", salary, re.I):
            salary = None
        jobs.append(make_job(
            "naukri", job_id, title_el.get_text(), url,
            company=comp.get_text() if comp else None,
            location=loc.get_text() if loc else None,
            description=html_to_text(snip.get_text()) if snip else None,
            posted_at=parse_date(posted.get_text(), now) if posted else None,
            salary=salary,
        ))
    return jobs


def build_api_url(keywords, location, remote, page):
    kw = " ".join(keywords) or "jobs"
    slug = build_url(keywords, location, remote, 1)[len(BASE) + 1:].split("?")[0]
    url = ("%s?noOfResults=%d&urlType=search_by_keyword&searchType=adv&keyword=%s&pageNo=%d"
           "&k=%s&seoKey=%s&src=jobsearchDesk"
           % (API, PAGE_SIZE, quote(kw), page, quote(kw), slug))
    if location:
        url += "&location=%s&l=%s" % (quote(location), quote(location))
    if remote:
        url += "&wfhType=2"
    return url


def _placeholder(item, kind):
    for ph in item.get("placeholders") or []:
        if isinstance(ph, dict) and ph.get("type") == kind and ph.get("label"):
            return ph["label"]
    return None


def parse_api(data, now=None):
    jobs, seen = [], set()
    for item in (data.get("jobDetails") if isinstance(data, dict) else None) or []:
        if not isinstance(item, dict):
            continue
        job_id, title = item.get("jobId"), item.get("title")
        if not job_id or not title or str(job_id) in seen:
            continue
        seen.add(str(job_id))
        url = urljoin(BASE, item.get("jdURL") or "/job-listings-%s" % job_id).split("?")[0]
        salary = _placeholder(item, "salary")
        if salary and re.search(r"not disclosed", salary, re.I):
            salary = None
        created = item.get("createdDate")
        posted = None
        if isinstance(created, (int, float)) and created > 0:
            posted = datetime.fromtimestamp(created / 1000, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        jobs.append(make_job(
            "naukri", job_id, title, url,
            company=item.get("companyName"),
            location=_placeholder(item, "location"),
            description=html_to_text(item.get("jobDescription")),
            posted_at=posted or parse_date(item.get("footerPlaceholderLabel"), now),
            salary=salary,
        ))
    return jobs


def _blocked(detail):
    return Blocked("blocked by Naukri's bot protection (%s)" % detail, None, "naukri.com")


def _search_api(fetcher, params, page):
    keywords = params.get("keywords") or []
    referer = build_url(keywords, params.get("location"), params.get("remote"), 1)
    url = build_api_url(keywords, params.get("location"), params.get("remote"), page)
    body = fetcher.get(url, dict(API_HEADERS, Referer=referer))
    try:
        return parse_api(json.loads(body))
    except ValueError:
        raise _blocked("the search API did not answer with JSON")


def _search_html(fetcher, params, page):
    html = fetcher.get(build_url(params.get("keywords") or [], params.get("location"),
                                 params.get("remote"), page))
    jobs = parse_search(html)
    if not jobs and not NO_RESULTS.search(html):
        # a results page names its search; the shell served to non-browser clients has no content at all
        raise _blocked("the results page has no job cards: it is rendered by a script and needs a captcha")
    return jobs


def search(fetcher, params):
    limit = params["limit"]
    jobs, seen = [], set()
    use_api, api_error = True, None
    for page in range(1, MAX_PAGES + 1):
        batch = None
        if use_api:
            try:
                batch = _search_api(fetcher, params, page)
            except Blocked as exc:
                use_api, api_error = False, exc
            except HttpError:
                if page > 1:
                    break
                use_api = False
        if batch is None:
            try:
                batch = _search_html(fetcher, params, page)
            except HttpError as exc:
                if page == 1:
                    if api_error is not None and isinstance(exc, Blocked):
                        raise _blocked("its search API and its results page both require a captcha")
                    raise exc
                break
        batch = [j for j in batch if j["externalId"] not in seen]
        if not batch:
            break
        for job in batch:
            seen.add(job["externalId"])
            jobs.append(job)
        if len(jobs) >= limit:
            break
    return jobs[:limit]
