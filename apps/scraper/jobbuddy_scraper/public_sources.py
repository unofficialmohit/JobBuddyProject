"""Public places outside the company's site where its addresses are published. Free, no keys.

Each source is one function returning findings ``{"email", "name", "foundOn", "contact"}``. ``contact`` says what an
address there is for: True when the company published it to be written to (a hiring post, an app's support contact),
False when it only belongs to someone who works there (a package maintainer, a paper's author). Those people are not
contacts: the caller uses them to learn the company's address format, and keeps shared inboxes only.

A source ends quietly when its site refuses, answers with an error or its time is up. Only documented APIs and pages
the site's robots.txt allows are read (which is why Google Play's search page and PyPI's JSON are not used).
"""

import html
import json
import logging
import re
import time
from urllib.parse import quote, urlsplit

from .http import HttpError
from .normalize import clean_text

log = logging.getLogger("jobbuddy_scraper.public_sources")

# ---- RULES: tweak here -----------------------------------------------------------
BUDGET_SECONDS = 15.0          # per source; they run side by side
HN_URL = "https://hn.algolia.com/api/v1/search_by_date?query=%s&tags=comment&hitsPerPage=100&numericFilters=created_at_i%%3E%d"
HN_MAX_AGE = 3 * 365 * 86400   # older hiring posts name people and inboxes that are often gone
HN_THREAD = re.compile(r"who is hiring", re.I)
NPM_URL = "https://registry.npmjs.org/-/v1/search?text=%s&size=100"
PACKAGIST_LIST_URL = "https://packagist.org/packages/list.json?vendor=%s"
PACKAGIST_URL = "https://packagist.org/packages/%s.json"
PACKAGIST_PACKAGES = 2
PAPERS_URL = ("https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=%s&format=json&resultType=core"
              "&pageSize=15&sort=P_PDATE_D%%20desc")
APPS_URL = "https://itunes.apple.com/search?term=%s&entity=software&limit=10"
PLAY_DEVELOPER_URL = "https://play.google.com/store/apps/developer?id=%s&hl=en"
PLAY_APP_URL = "https://play.google.com/store/apps/details?id=%s&hl=en"
PLAY_APPS = 2
# mailboxes of the package itself: neither a person nor a way to reach the company
PACKAGE_LOCALS = re.compile(r"^(npm\w*|packages?|open-?source|oss|dev|devs|developers?|engineering|tech|github|bots?|ci|"
                            r"security|admin|root|hostmaster|webmaster)$")
# ---------------------------------------------------------------------------------


class _Stop(Exception):
    """Refused or out of time: stop the source."""


class _Web:
    """GETs for one source: None for a failed request, ``_Stop`` once refused or out of time."""

    def __init__(self, fetcher, clock):
        self.fetcher, self.clock = fetcher, clock
        self.deadline = clock() + BUDGET_SECONDS

    def text(self, url, accept=None):
        if self.clock() >= self.deadline:
            raise _Stop("time box reached")
        try:
            return self.fetcher.get(url, {"Accept": accept} if accept else None)
        except HttpError as exc:
            if exc.status in (403, 429):
                raise _Stop("HTTP %d" % exc.status)
            return None

    def json(self, url):
        try:
            data = json.loads(self.text(url, "application/json") or "null")
        except ValueError:
            return {}
        return data if isinstance(data, dict) else {}


def _dicts(value):
    return [v for v in value if isinstance(v, dict)] if isinstance(value, list) else []


def _label(domain):
    return domain.split(".")[0]


def _on_domain(host, domain):
    return host == domain or host.endswith("." + domain)


def _maintainer(email, name, url, domain, extract):
    """A finding for someone's own address in a package or paper, or None when it is not on the domain."""
    addresses = extract(email if isinstance(email, str) else "", domain)
    if not addresses or PACKAGE_LOCALS.match(addresses[0].partition("@")[0]):
        return None
    return {"email": addresses[0], "name": clean_text(name) if isinstance(name, str) else None, "foundOn": url,
            "contact": False}


def hacker_news(web, company, domain, extract):
    """The company's posts in the monthly "Who is hiring?" threads: where a hiring person leaves an address."""
    since = int(time.time()) - HN_MAX_AGE
    out = []
    for words in dict.fromkeys(['"%s" hiring' % domain, '"%s" hiring' % company if company else None]):
        if not words:
            continue
        for hit in _dicts(web.json(HN_URL % (quote(words), since)).get("hits")):
            if not HN_THREAD.search(str(hit.get("story_title") or "")):
                continue
            text = html.unescape(re.sub(r"<[^>]+>", " ", str(hit.get("comment_text") or "")))
            url = "https://news.ycombinator.com/item?id=%s" % hit.get("objectID")
            out += [{"email": e, "name": None, "foundOn": url, "contact": True} for e in extract(text, domain)]
    return out


def npm(web, company, domain, extract):
    """Maintainers of the company's npm packages."""
    out = []
    for item in _dicts(web.json(NPM_URL % quote(_label(domain))).get("objects")):
        package = item.get("package") if isinstance(item.get("package"), dict) else {}
        url = "https://www.npmjs.com/package/%s" % package.get("name")
        out += [_maintainer(m.get("email"), None, url, domain, extract) for m in _dicts(package.get("maintainers"))]
    return out


def packagist(web, company, domain, extract):
    """Authors named in the company's PHP packages."""
    names = web.json(PACKAGIST_LIST_URL % quote(_label(domain))).get("packageNames")
    out = []
    for name in [n for n in names if isinstance(n, str)][:PACKAGIST_PACKAGES] if isinstance(names, list) else []:
        package = web.json(PACKAGIST_URL % quote(name)).get("package")
        versions = package.get("versions") if isinstance(package, dict) else None
        for version in _dicts(list(versions.values()) if isinstance(versions, dict) else []):
            out += [_maintainer(a.get("email"), a.get("name"), "https://packagist.org/packages/" + name, domain, extract)
                    for a in _dicts(version.get("authors"))]
    return out


def google_play(web, company, domain, extract):
    """The contact address on the company's Android app pages.

    Play's search page is off limits to programs, so the apps come from the developer page of that exact name, or
    from Apple's app search: the same company often uses one id in both stores.
    """
    if not company:
        return []
    page = web.text(PLAY_DEVELOPER_URL % quote(company)) or ""
    ids = list(dict.fromkeys(re.findall(r"/store/apps/details\?id=([\w.]+)", page)))[:1]
    if not ids:
        for app in _dicts(web.json(APPS_URL % quote(company)).get("results")):
            bundle = str(app.get("bundleId") or "")
            seller = (urlsplit(str(app.get("sellerUrl") or "")).hostname or "").lower()
            own = _on_domain(seller, domain) or bundle.lower().startswith(".".join(reversed(domain.split("."))) + ".")
            if own and re.fullmatch(r"[A-Za-z]\w*(?:\.[A-Za-z]\w*)+", bundle) and bundle not in ids:
                ids.append(bundle)
    out = []
    for app_id in ids[:PLAY_APPS]:
        url = PLAY_APP_URL % quote(app_id)
        for address in re.findall(r"mailto:([^\"'?&<>\s]+)", web.text(url) or ""):
            out += [{"email": e, "name": None, "foundOn": url, "contact": True} for e in extract(address, domain)]
    return out


def research_papers(web, company, domain, extract):
    """Authors who gave a company address in a paper (Europe PMC: medicine, pharma, biotech, universities)."""
    found = web.json(PAPERS_URL % quote('AFF:"%s"' % domain)).get("resultList")
    out = []
    for paper in _dicts(found.get("result") if isinstance(found, dict) else None):
        url = "https://europepmc.org/article/%s/%s" % (paper.get("source"), paper.get("id"))
        authors = paper.get("authorList")
        for author in _dicts(authors.get("author") if isinstance(authors, dict) else None):
            name = " ".join(str(author.get(k) or "").split(" ")[0] for k in ("firstName", "lastName")).strip()
            details = author.get("authorAffiliationDetailsList")
            for place in _dicts(details.get("authorAffiliation") if isinstance(details, dict) else None):
                # one affiliation text can hold several authors' addresses: the caller keeps the name only when
                # the address is built from it
                out += [_maintainer(e, name, url, domain, extract) for e in extract(str(place.get("affiliation")), domain)]
    return out


SOURCES = {
    "hackernews": hacker_news,
    "npm": npm,
    "packagist": packagist,
    "googleplay": google_play,
    "europepmc": research_papers,
}


def find(source, fetcher, company, domain, extract, clock=time.monotonic):
    """Findings of one source, each (address, name) once. ``extract(text, domain)`` returns a text's addresses."""
    out = []
    try:
        out = SOURCES[source](_Web(fetcher, clock), company, domain, extract)
    except _Stop as exc:
        log.info("%s ended: %s", source, exc)
    except Exception as exc:  # an unexpected answer must never fail the scrape
        log.info("%s failed: %s", source, exc.__class__.__name__)
    return list({(f["email"], f["name"]): f for f in reversed(out) if f}.values())[::-1]
