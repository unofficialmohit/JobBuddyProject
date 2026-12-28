"""Jobberman (Nigeria, Ghana) and BrighterMonday (Kenya, Uganda, Tanzania): one platform, one parser.

robots.txt forbids their search (``/jobs?q=``) and ``/job/`` pages but allows the category listings
(``/jobs/software-data``, ``/jobs/software-data/remote``) and the job pages (``/listings/<slug>``), so those are what is read.
"""

import re
from urllib.parse import urljoin

from bs4 import BeautifulSoup

from ..normalize import clean_text, make_job, parse_date
from . import sites

SITES = {
    "jobberman": {"ng": "https://www.jobberman.com", "gh": "https://www.jobberman.com.gh"},
    "brightermonday": {"ke": "https://www.brightermonday.co.ke", "ug": "https://www.brightermonday.co.ug",
                       "tz": "https://www.brightermonday.co.tz"},
}
DEFAULT = {"jobberman": "ng", "brightermonday": "ke"}
CATEGORY_PATHS = {"dev": "software-data", "data": "software-data", "design": "creative-design",
                  "product": "product-project-management"}
LISTING_PAGES = 2
SALARY = re.compile(r"[A-Z]{3} ?[\d,.]+(?: ?- ?[\d,.]+)?|confidential", re.I)
POSTED = re.compile(r"^posted\b", re.I)
BADGES = ("featured", "skill assessment")


def base_url(source, country):
    by_country = SITES[source]
    return by_country.get((country or "").lower()) or by_country[DEFAULT[source]]


def listing_urls(source, params):
    base = base_url(source, params.get("country"))
    paths = list(dict.fromkeys(CATEGORY_PATHS[c] for c in sites.categories(params.get("keywords"))))[:2]
    firsts = ["%s/jobs/%s" % (base, p) for p in paths] or ["%s/jobs" % base]
    if params.get("remoteOnly"):
        firsts = [f + "/remote" for f in firsts]
    return [u for first in firsts for u in [first] + ["%s?page=%d" % (first, n) for n in range(2, LISTING_PAGES + 1)]]


def parse_listing(source):
    def parse(html, page_url):
        jobs = []
        for card in BeautifulSoup(html, "html.parser").select('article[data-cy="listing-cards-components"]'):
            link = card.select_one('a[data-cy="listing-title-link"]')
            if not link or not link.get("href"):
                continue
            url = urljoin(page_url, link["href"]).split("?")[0]
            company = card.select_one("p span.truncate, p a.truncate")  # a link when the employer is verified
            facts = [clean_text(s.get_text(" ")) for s in card.select("span.inline-flex")]
            facts = [f for f in facts if f and f.lower() not in BADGES]
            posted = next((f for f in facts if POSTED.match(f)), None)
            salary = next((f for f in facts if SALARY.fullmatch(f)), None)
            others = [f for f in facts if f not in (posted, salary)]
            summary = next((clean_text(p.get_text(" ")) for p in card.select("p")
                            if len(p.get_text(" ", strip=True)) > 60), None)
            job = make_job(
                source, url.rstrip("/").rsplit("/", 1)[-1], link.get_text(" "), url,
                company=company.get_text(" ") if company else None,
                # the facts row: location, then the job type
                location=others[0] if others else None,
                description=summary,
                posted_at=parse_date(POSTED.sub("", posted).strip()) if posted else None,
                salary=None if not salary or salary.lower() == "confidential" else salary,
            )
            if job["title"] and job["company"]:
                jobs.append(job)
        return jobs
    return parse


def search_for(source):
    def search(fetcher, params):
        return sites.search_listings(fetcher, params, source, listing_urls(source, params), parse_listing(source))
    return search
