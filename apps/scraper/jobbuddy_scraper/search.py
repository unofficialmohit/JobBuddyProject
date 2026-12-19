"""Find company emails and websites through a web search backend.

Backends: a SearXNG instance (``SEARXNG_URL`` or the request's ``searxngUrl``, JSON API) or, when
none is set, DuckDuckGo's HTML endpoint. Every request goes through the polite fetcher (one request
per host at a time, 1.5 s apart). A backend is dropped for the rest of the run on HTTP 429 or when
it serves a captcha / "unusual traffic" page.
"""

import difflib
import json
import logging
import re
import time
from urllib.parse import parse_qs, quote_plus, unquote, urlsplit

from bs4 import BeautifulSoup

from .http import HttpError, RateLimited
from .normalize import bare_domain, clean_text

log = logging.getLogger("jobbuddy_scraper.search")

# ---- RULES: tweak here -----------------------------------------------------------
MAX_QUERIES = 6
PAGES_PER_QUERY = 2
DDG_URL = "https://html.duckduckgo.com/html/"
NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
NOMINATIM_USER_AGENT = "JobBuddy-self-hosted/1.0 (company website lookup for a job search tool)"
BLOCKED_DOMAINS = {
    # free mail
    "gmail.com", "googlemail.com", "yahoo.com", "outlook.com", "hotmail.com", "live.com", "icloud.com",
    "aol.com", "proton.me", "protonmail.com", "gmx.com", "mail.com", "zoho.com", "yandex.com",
    # email finders and data aggregators
    "hunter.io", "snov.io", "apollo.io", "rocketreach.co", "zoominfo.com", "lusha.com", "signalhire.com",
    "contactout.com", "skrapp.io", "voilanorbert.com", "tomba.io", "getprospect.com", "clearbit.com",
    "leadiq.com", "adapt.io", "email-format.com", "emailsherlock.com", "crunchbase.com", "dnb.com",
    "owler.com", "cbinsights.com", "pitchbook.com", "growjo.com", "datanyze.com", "kompass.com",
    "yellowpages.com", "justdial.com", "indiamart.com", "mapquest.com", "yelp.com",
    # social, jobs boards, reference
    "linkedin.com", "facebook.com", "twitter.com", "x.com", "instagram.com", "youtube.com", "tiktok.com",
    "pinterest.com", "reddit.com", "quora.com", "medium.com", "github.com", "wikipedia.org", "glassdoor.com",
    "glassdoor.co.in", "indeed.com", "naukri.com", "monster.com", "ziprecruiter.com", "wellfound.com",
    "angel.co", "simplyhired.com", "foundit.in", "shine.com", "timesjobs.com", "internshala.com",
    "ambitionbox.com", "comparably.com", "g2.com", "trustpilot.com", "google.com", "bing.com",
    "duckduckgo.com", "maps.google.com", "openstreetmap.org", "apple.com", "amazon.com",
}
COMPANY_SUFFIXES = {"inc", "incorporated", "llc", "ltd", "limited", "pvt", "private", "plc", "corp",
                    "corporation", "co", "company", "gmbh", "ag", "sa", "llp", "pte", "pty", "bv", "the"}
SECOND_LEVEL = {"co", "com", "org", "net", "gov", "ac", "edu"}
CLEARBIT_URL = "https://autocomplete.clearbit.com/v1/companies/suggest"
PROBE_TLDS = [".com", ".io", ".co", ".in", ".co.in"]
PROBE_BUDGET_SECONDS = 10.0
PARKED = re.compile(r"domain (?:name )?(?:is )?for sale|buy this domain|parked|this domain may be for sale", re.I)
# ---------------------------------------------------------------------------------


class Blocked(Exception):
    """The backend refused us (429, captcha); stop using it for this run."""


def is_blocked_domain(domain):
    domain = (domain or "").lower()
    return any(domain == b or domain.endswith("." + b) for b in BLOCKED_DOMAINS)


class SearxngBackend:
    name = "searxng"

    def __init__(self, fetcher, base_url):
        self.fetcher = fetcher
        self.base = base_url.rstrip("/")

    def search(self, query, page):
        url = "%s/search?q=%s&format=json&pageno=%d" % (self.base, quote_plus(query), page)
        try:
            body = self.fetcher.get(url, {"Accept": "application/json"})
        except RateLimited as exc:
            raise Blocked(str(exc))
        try:
            data = json.loads(body)
        except ValueError:
            raise Blocked("SearXNG did not answer with JSON (is the json format enabled?)")
        out = []
        for item in data.get("results") or []:
            if isinstance(item, dict):
                out.append({"title": clean_text(item.get("title")) or "",
                            "snippet": clean_text(item.get("content")) or "",
                            "url": item.get("url") or ""})
        return out


class DuckDuckGoBackend:
    name = "duckduckgo"
    BLOCK_RE = re.compile(r"anomaly|captcha|unusual traffic|are you a human", re.I)

    def __init__(self, fetcher):
        self.fetcher = fetcher

    def search(self, query, page):
        url = "%s?q=%s" % (DDG_URL, quote_plus(query))
        if page > 1:
            url += "&s=%d&dc=%d" % ((page - 1) * 30, (page - 1) * 30 + 1)
        try:
            html = self.fetcher.get(url)
        except RateLimited as exc:
            raise Blocked(str(exc))
        soup = BeautifulSoup(html, "html.parser")
        results = soup.select(".result")
        if not results and self.BLOCK_RE.search(html):
            raise Blocked("DuckDuckGo asked for a captcha")
        out = []
        for res in results:
            link = res.select_one("a.result__a")
            if link is None:
                continue
            snippet = res.select_one(".result__snippet")
            out.append({"title": clean_text(link.get_text(" ")) or "",
                        "snippet": clean_text(snippet.get_text(" ")) if snippet else "",
                        "url": _unwrap(link.get("href") or "")})
        return out


def _unwrap(href):
    """DuckDuckGo wraps result links in a redirect (``/l/?uddg=<url>``)."""
    if "uddg=" in href:
        value = parse_qs(urlsplit(href).query).get("uddg")
        if value:
            return unquote(value[0])
    return href


def make_backend(fetcher, searxng_url=None):
    base = (searxng_url or "").strip()
    if base.startswith(("http://", "https://")):
        return SearxngBackend(fetcher, base)
    return DuckDuckGoBackend(fetcher)


class Searcher:
    """Runs queries on one backend and stops using it once it blocks us."""

    def __init__(self, backend):
        self.backend = backend
        self.blocked = None

    def run(self, queries, pages=PAGES_PER_QUERY):
        """Yield result dicts for each query (up to ``pages`` pages each)."""
        for query in queries:
            for page in range(1, pages + 1):
                if self.blocked:
                    return
                try:
                    items = self.backend.search(query, page)
                except Blocked as exc:
                    self.blocked = str(exc)
                    log.warning("web search stopped for this run: %s", exc)
                    return
                except HttpError as exc:
                    log.info("web search failed: %s", exc)
                    break
                if not items:
                    break
                for item in items:
                    yield item


def email_queries(company, domain, names, guessed_locals_for=None):
    """At most MAX_QUERIES search queries for company emails."""
    queries = ['"%s" email' % domain,
               '"%s" hr OR careers OR recruitment email' % domain,
               "site:%s email OR contact" % domain]
    if company:
        queries.append('"%s" careers email' % company)
    for full in names or []:
        queries.append('"%s" "%s" email' % (full, domain))
        if guessed_locals_for:
            literals = guessed_locals_for(full)
            if literals:
                queries.append(" OR ".join('"%s@%s"' % (l, domain) for l in literals))
    return queries[:MAX_QUERIES]


def find_emails(searcher, company, domain, names, guess_module, extract):
    """Return ``[{email, foundOn}]`` for addresses on ``domain`` seen in result titles and snippets.

    ``extract(text, domain)`` returns the addresses found in a text.
    """
    def literal_locals(full):
        pair = guess_module._split_name(full)
        if not pair:
            return []
        first, last = pair
        return ["%s.%s" % (first, last), first[0] + last, first]

    found = {}
    for item in searcher.run(email_queries(company, domain, names[:2], literal_locals)):
        text = "%s %s" % (item["title"], item["snippet"])
        for email in extract(text, domain):
            found.setdefault(email, item["url"] or None)
    return [{"email": e, "foundOn": u} for e, u in found.items()]


# ---- company website lookup -------------------------------------------------------

def _compact(company):
    words = [w for w in re.split(r"[^a-z0-9]+", _ascii(company)) if w]
    significant = [w for w in words if w not in COMPANY_SUFFIXES] or words
    return "".join(significant), significant


def _ascii(text):
    import unicodedata
    return unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode().lower()


def _label(domain):
    parts = domain.split(".")
    if len(parts) >= 3 and parts[-2] in SECOND_LEVEL:
        return parts[-3]
    return parts[-2] if len(parts) >= 2 else parts[0]


def resembles(company, domain):
    """True when ``domain``'s name part looks like the company name."""
    compact, words = _compact(company)
    label = re.sub(r"[^a-z0-9]", "", _label(domain))
    if not compact or not label or is_blocked_domain(domain):
        return False
    if label == compact:
        return True
    if len(label) >= 4 and (label in compact or compact in label):
        return True
    return len(words[0]) >= 4 and words[0] in label


def _origin(url):
    parts = urlsplit(url if "//" in url else "//" + url)
    host = (parts.hostname or "").lower()
    return "%s://%s" % (parts.scheme if parts.scheme in ("http", "https") else "https", host) if host else None


def website_from_search(searcher, company):
    for item in searcher.run(['%s official website' % company, '"%s" careers' % company], pages=1):
        domain = bare_domain(item["url"])
        if domain and resembles(company, domain):
            return _origin(item["url"])
    return None


def lookup_maps(fetcher, company):
    """OpenStreetMap Nominatim: returns ``(website_origin_or_None, [emails])`` from place tags."""
    url = "%s?q=%s&format=jsonv2&extratags=1&limit=5" % (NOMINATIM_URL, quote_plus(company))
    try:
        data = json.loads(fetcher.get(url, {"User-Agent": NOMINATIM_USER_AGENT,
                                            "Accept": "application/json"}))
    except (HttpError, ValueError):
        return None, []
    website, emails = None, []
    for place in data if isinstance(data, list) else []:
        tags = place.get("extratags") if isinstance(place, dict) else None
        if not isinstance(tags, dict):
            continue
        site = tags.get("website") or tags.get("contact:website")
        domain = bare_domain(site) if isinstance(site, str) else None
        if not domain or not resembles(company, domain):
            continue
        if website is None:
            website = _origin(site)
        for key in ("email", "contact:email"):
            for addr in re.split(r"[;,]", tags.get(key) or ""):
                addr = addr.strip().lower()
                if addr.endswith("@" + domain) or addr.endswith("." + domain):
                    emails.append(addr)
        if website:
            break
    return website, emails


def lookup_autocomplete(fetcher, company):
    """Company-name suggestion service (no key): the origin of a suggestion whose name closely matches."""
    compact, _ = _compact(company)
    if not compact:
        return None
    try:
        data = json.loads(fetcher.get("%s?query=%s" % (CLEARBIT_URL, quote_plus(company)),
                                      {"Accept": "application/json"}))
    except (HttpError, ValueError):
        return None
    for item in data if isinstance(data, list) else []:
        if not isinstance(item, dict) or not isinstance(item.get("name"), str):
            continue
        domain = bare_domain(item.get("domain") if isinstance(item.get("domain"), str) else None)
        if not domain or is_blocked_domain(domain):
            continue
        other, _ = _compact(item["name"])
        close = other == compact or difflib.SequenceMatcher(None, other, compact).ratio() >= 0.85
        if close and (resembles(company, domain) or other == compact):
            return "https://" + domain
    return None


def _page_title(html):
    m = re.search(r"<title[^>]*>(.*?)</title>", html or "", re.I | re.S)
    return clean_text(m.group(1)) if m else ""


def probe_domains(fetcher, company, clock=time.monotonic, budget=PROBE_BUDGET_SECONDS):
    """Try ``{name}.com``, ``.io``, ``.co``, ``.in``, ``.co.in``; accept a live page whose title
    carries the company name and which is not a parked / for-sale page."""
    compact, words = _compact(company)
    if len(compact) < 3:
        return None
    deadline = clock() + budget
    for tld in PROBE_TLDS:
        if clock() >= deadline:
            break
        url = "https://%s%s/" % (compact, tld)
        try:
            html = fetcher.get(url)
        except RateLimited:
            break
        except HttpError:
            continue
        if PARKED.search(html or ""):
            continue
        title = re.sub(r"[^a-z0-9]", "", _ascii(_page_title(html)))
        if title and (compact in title or (len(words[0]) >= 4 and words[0] in title)):
            return _origin(url)
    return None


def find_website(fetcher, searcher, company):
    """Official site for ``company``. Returns ``(origin, emails)``.

    Order: name-suggestion service, guessed domains, web search, then OpenStreetMap."""
    site = lookup_autocomplete(fetcher, company) or probe_domains(fetcher, company)
    if site:
        return site, []
    site = website_from_search(searcher, company) if searcher is not None else None
    if site:
        return site, []
    return lookup_maps(fetcher, company)
