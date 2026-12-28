"""Job Bank (jobbank.gc.ca): the Government of Canada's job board. Its search pages are open to crawlers."""

import re
from urllib.parse import quote_plus

from bs4 import BeautifulSoup

from ..normalize import clean_text, html_to_text, make_job, parse_date
from . import sites

BASE = "https://www.jobbank.gc.ca"
REMOTE_FILTER = "&fskl=15141"  # its "Work location: Remote" filter


def listing_urls(params):
    terms = [k for k in (params.get("keywords") or []) if k][:2] or ["developer"]
    where = "&locationstring=%s" % quote_plus(params["location"]) if params.get("location") else ""
    remote = REMOTE_FILTER if params.get("remoteOnly") else ""
    return ["%s/jobsearch/jobsearch?searchstring=%s%s%s&sort=D" % (BASE, quote_plus(t), where, remote) for t in terms]


def _text(node, selector, drop=None):
    el = node.select_one(selector)
    if not el:
        return None
    for hidden in el.select(".wb-inv"):  # screen-reader labels ("Location", "Salary")
        hidden.decompose()
    text = clean_text(el.get_text(" "))
    return re.sub(drop, "", text, flags=re.I).strip() if text and drop else text


def parse_listing(html, page_url):
    jobs = []
    for card in BeautifulSoup(html, "html.parser").select("article"):
        link = card.select_one("a.resultJobItem")
        title = _text(card, ".noctitle")
        if not link or not title:
            continue
        ident = re.search(r"/jobposting/(\d+)", link.get("href", ""))
        if not ident:
            continue
        url = "%s/jobsearch/jobposting/%s" % (BASE, ident.group(1))  # without the session id
        mode = (_text(card, ".telework") or "").lower()
        salary = _text(card, "li.salary", r"^salary\s*")
        jobs.append(make_job(
            "jobbank", ident.group(1), title, url,
            company=_text(card, "li.business"),
            location=_text(card, "li.location", r"^location\s*"),
            remote=True if "remote" in mode else (False if "on site" in mode else None),
            posted_at=parse_date(_text(card, "li.date")),
            # Job Bank's "$" is the Canadian dollar
            salary=salary.replace("$", "CAD ") if salary else None,
        ))
    return jobs


JOB_PAGE_PARTS = ("responsibilities", "experienceRequirements", "educationRequirements", "skills",
                  "employmentType", "workHours")


def read_job_page(job, html, url):
    """Job Bank pages carry schema.org data as RDFa (``property=``) attributes, not JSON-LD."""
    page = BeautifulSoup(html, "html.parser")
    parts = []
    for name in JOB_PAGE_PARTS:
        for el in page.select('[property~="%s"]' % name):
            text = html_to_text(str(el))
            if text and text not in parts:
                parts.append(text)
    if parts:
        job["description"] = "\n\n".join(parts)
    if not job.get("location"):
        job["location"] = _text(page, '[property="joblocation"]')


def search(fetcher, params):
    return sites.search_listings(fetcher, params, "jobbank", listing_urls(params), parse_listing, read_job_page)

