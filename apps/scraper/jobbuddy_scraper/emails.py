"""Crawl a company site and extract contact emails.

Follows same-domain links breadth-first (contact/about/careers-like pages first) up to a page cap,
decodes ``mailto:`` links, Cloudflare ``data-cfemail`` values and ``name [at] domain [dot] com``
obfuscation, filters junk and rates confidence. Then guesses hiring addresses and keeps the ones
the mail server confirms (see ``guess.py``).
"""

import logging
import re
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import unquote, urljoin, urlsplit
from urllib.robotparser import RobotFileParser

from bs4 import BeautifulSoup

from . import commoncrawl, crawler, github, guess, pattern, public_sources, quality, search
from .http import HttpError, RateLimited
from .normalize import bare_domain, clean_text

log = logging.getLogger("jobbuddy_scraper.emails")

# where addresses come from, for /v1/health: the company's site, the lookups outside it, and checked guesses
SOURCE_NAMES = ["website", "websearch", "maps", "commoncrawl", "github", *public_sources.SOURCES, "guess"]

# ---- RULES: tweak here -----------------------------------------------------------
PAGE_PATHS = ["/", "/contact", "/careers", "/about", "/team", "/company", "/press", "/imprint",
              "/impressum", "/.well-known/security.txt", "/contact-us", "/about-us", "/jobs", "/join-us"]
MAX_SITEMAP_URLS = 200
MAX_SITEMAP_FILES = 3
NAME_BEFORE, NAME_AFTER = 160, 80   # characters searched around an address for the owner's name
LINK_WORDS = re.compile(r"contact|about|career|job|team|people|hiring|join|work-with|company|"
                        r"imprint|impressum|privacy|legal|vacanc|opening|recruit|press", re.I)
MAX_LINK_WORDS = 4   # "work with our team" is a page about the company, a longer title is an article
DEFAULT_MAX_PAGES = 15
# seconds one company-site crawl may take on Scrapy
CRAWL_BUDGET_SECONDS = 60
SKIP_EXTENSIONS = re.compile(r"\.(png|jpe?g|gif|svg|webp|ico|css|js|json|xml|woff2?|ttf|pdf|zip|"
                             r"mp[34]|avi|mov|docx?|xlsx?|pptx?|rss)$", re.I)
HIRING_LOCALS = re.compile(r"^(hr|hiring|recruit\w*|careers?|talent\w*|jobs?|people|apply|"
                           r"join|work|humanresources|human-resources|staffing)([._-].*)?$", re.I)
GENERAL_LOCALS = {"info", "hello", "contact", "hi", "team", "office", "mail", "enquiry",
                  "enquiries", "inquiries", "inquiry", "general", "connect", "reach", "hey"}
ROLE_LOCALS = {"support", "sales", "billing", "admin", "press", "legal", "help", "abuse",
               "security", "privacy", "marketing", "accounts", "finance", "webmaster",
               "postmaster", "media", "partners", "partnerships", "feedback", "service"}
JUNK_LOCALS = re.compile(r"^(no-?reply|do-?not-?reply|donotreply|mailer-daemon|sentry|bounce\w*|"
                         r"unsubscribe|user|your-?email|youremail|name|email|test|username)$", re.I)
JUNK_DOMAINS = {"example.com", "example.org", "domain.com", "email.com", "yourdomain.com",
                "sentry.io", "sentry-next.wixpress.com", "wixpress.com", "wix.com",
                "sentry.wixpress.com", "schema.org", "w3.org"}
FILE_TLDS = {"png", "jpg", "jpeg", "gif", "svg", "webp", "ico", "css", "js", "woff", "woff2",
             "ttf", "pdf", "mp4", "map"}
HIRING_CONTEXT = re.compile(r"\b(hiring|apply|application|resume|cv|recruit\w*|vacanc\w*|"
                            r"open positions?|send your)\b", re.I)
ROLE_WORDS = re.compile(r"\b(manager|engineer|recruiter|head|lead|director|founder|co-?founder|"
                        r"ceo|cto|coo|cfo|hr|talent|officer|president|partner|specialist|"
                        r"executive|vp)\b", re.I)
NAME_RE = re.compile(r"^[A-Z][a-zA-Z'’-]+(?: [A-Z][a-zA-Z.'’-]+){1,3}$")
# ---------------------------------------------------------------------------------

EMAIL_RE = re.compile(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+")
_AT = r"\s*[\[\(\{<]\s*at\s*[\]\)\}>]\s*"
_DOT = r"\s*[\[\(\{<]\s*dot\s*[\]\)\}>]\s*"
OBFUSCATED_RE = re.compile(
    r"([a-zA-Z0-9._%+-]+)" + _AT + r"([a-zA-Z0-9-]+(?:(?:" + _DOT + r"|\.)[a-zA-Z0-9-]+)+)", re.I)
_PLAIN_AT_DOT_RE = re.compile(
    r"\b([a-zA-Z0-9._%+-]+)\s+at\s+([a-zA-Z0-9-]+(?:\s+dot\s+[a-zA-Z0-9-]+)+)\b", re.I)
_BRACKET_AT_RE = re.compile(r"\s*[\[\(\{<]\s*@\s*[\]\)\}>]\s*")
_NAME_PAIR_RE = re.compile(
    r"(?=\b([A-Z][a-zA-Z'’-]+)\s+((?:(?:van|von|de|der|da|di|del|den|ter|la|le)\s+)*[A-Z][a-zA-Z'’-]+)\b)")
DONE = (-1, -1)  # better than any (priority, depth): a page already read never comes back
CONF_ORDER = {"high": 3, "medium": 2, "low": 1}


def decode_cfemail(hexstr):
    """Decode Cloudflare's data-cfemail value."""
    try:
        key = int(hexstr[:2], 16)
        return "".join(chr(int(hexstr[i:i + 2], 16) ^ key) for i in range(2, len(hexstr), 2))
    except (ValueError, IndexError):
        return None


def _deobfuscate(text):
    def repl(m):
        domain = re.sub(_DOT, ".", m.group(2), flags=re.I)
        return "%s@%s" % (m.group(1), domain)
    def plain(m):
        return "%s@%s" % (m.group(1), re.sub(r"\s+dot\s+", ".", m.group(2), flags=re.I))
    text = _BRACKET_AT_RE.sub("@", text)
    text = OBFUSCATED_RE.sub(repl, text)
    return _PLAIN_AT_DOT_RE.sub(plain, text)


def is_junk(email, domain):
    local, _, host = email.partition("@")
    if not local or not host:
        return True
    if JUNK_LOCALS.match(local) or host in JUNK_DOMAINS:
        return True
    if host.rsplit(".", 1)[-1] in FILE_TLDS or re.fullmatch(r"\d+x", host.split(".")[0]):
        return True
    if re.fullmatch(r"[0-9a-f]{16,}", local):  # tracking hashes
        return True
    if domain and not (host == domain or host.endswith("." + domain)):
        return True
    return False


def rate(email, on_careers_page, context):
    local = email.split("@")[0]
    if HIRING_LOCALS.match(local):
        return "high"
    if on_careers_page and HIRING_CONTEXT.search(context or ""):
        return "high"
    if local in GENERAL_LOCALS:
        return "medium"
    if local not in ROLE_LOCALS and re.fullmatch(r"[a-z]{2,}(?:[._-][a-z]{1,})?", local):
        return "medium"  # looks like a person: first / first.last / f.last
    return "low"


def _person_near(node, email):
    """Find a name and role in the small container that holds the address."""
    cur = node
    for _ in range(4):
        cur = getattr(cur, "parent", None)
        if cur is None or not hasattr(cur, "stripped_strings"):
            return None, None
        strings = [clean_text(s) for s in cur.stripped_strings]
        text = " ".join(s for s in strings if s)
        if len(text) > 180:
            return None, None
        if email in text.lower() or len(strings) >= 2:
            name = role = None
            for s in strings:
                if not s or "@" in s:
                    continue
                if name is None and NAME_RE.match(s):
                    name = s
                elif role is None and len(s) < 60 and ROLE_WORDS.search(s):
                    role = s
            if name or role:
                return name, role
    return None, None


def _name_in_window(text, start, end, local):
    """A "Firstname Lastname" near the address whose name renders ``local`` with a known template."""
    before = text[max(0, start - NAME_BEFORE):start]
    after = text[end:end + NAME_AFTER]
    pairs = [m.group(1) + " " + m.group(2) for m in _NAME_PAIR_RE.finditer(before)][::-1]
    pairs += [m.group(1) + " " + m.group(2) for m in _NAME_PAIR_RE.finditer(after)]
    for full in pairs:  # nearest first
        if pattern.matching_templates(local, full):
            return full
    return None


def _owner_name(email, dom_name, text, lowered):
    """Name for ``email``: from the text around it, or the page markup; kept only when the local
    part is one of the name's address formats (so "Contact Us" never becomes a person)."""
    local = email.partition("@")[0]
    if HIRING_LOCALS.match(local) or local in GENERAL_LOCALS or local in ROLE_LOCALS:
        return None  # shared inboxes have no single owner
    pos = lowered.find(email)
    while pos != -1:
        name = _name_in_window(text, pos, pos + len(email), local)
        if name:
            return name
        pos = lowered.find(email, pos + 1)
    if dom_name and pattern.matching_templates(local, dom_name):
        return dom_name
    return None


def extract_emails(html, page_url, domain):
    """Return a list of {email, name, role, confidence, foundOn} found on one page."""
    soup = BeautifulSoup(html, "html.parser")
    path = urlsplit(page_url).path.lower()
    on_careers = bool(re.search(r"career|job|hiring|join|work-with", path))
    found = {}

    def add(email, node, context):
        email = email.strip().strip(".,;:()<>[]").lower()
        if not EMAIL_RE.fullmatch(email) or is_junk(email, domain):
            return
        name, role = _person_near(node, email) if node is not None else (None, None)
        entry = {"email": email, "name": name, "role": role,
                 "confidence": rate(email, on_careers, context), "foundOn": page_url}
        old = found.get(email)
        if old is None:
            found[email] = entry
        else:
            if CONF_ORDER[entry["confidence"]] > CONF_ORDER[old["confidence"]]:
                old["confidence"] = entry["confidence"]
            old["name"] = old["name"] or name
            old["role"] = old["role"] or role

    for a in soup.find_all("a", href=True):
        href = a["href"]
        if href.lower().startswith("mailto:"):
            addr = href[7:].split("?")[0].split(",")[0]
            add(unquote(addr), a, a.parent.get_text(" ") if a.parent else "")
    for el in soup.find_all(attrs={"data-cfemail": True}):
        decoded = decode_cfemail(el["data-cfemail"])
        if decoded:
            add(decoded, el, el.parent.get_text(" ") if el.parent else "")
    for a in soup.find_all("a", href=re.compile(r"/cdn-cgi/l/email-protection#")):
        decoded = decode_cfemail(a["href"].split("#", 1)[1])
        if decoded:
            add(decoded, a, a.parent.get_text(" ") if a.parent else "")

    for script in soup(["script", "style"]):
        script.decompose()
    for node in soup.find_all(string=True):
        text = _deobfuscate(str(node))
        for m in EMAIL_RE.finditer(text):
            context = text[max(0, m.start() - 120): m.end() + 120]
            if node.parent is not None:
                context = node.parent.get_text(" ")[:400] or context
            add(m.group(0), node, context)
    text = _deobfuscate(soup.get_text(" "))
    lowered = text.lower()
    for entry in found.values():
        entry["name"] = _owner_name(entry["email"], entry["name"], text, lowered)
        entry["_src"] = {page_url}
    return list(found.values())


def normalize_url(url):
    """Drop the fragment, lowercase the host, strip a trailing slash (the root stays ``/``)."""
    parts = urlsplit(url.strip())
    if parts.scheme not in ("http", "https") or not parts.hostname:
        return None
    path = parts.path.rstrip("/") or "/"
    netloc = parts.hostname.lower() + (":%d" % parts.port if parts.port else "")
    return "%s://%s%s%s" % (parts.scheme, netloc, path, "?" + parts.query if parts.query else "")


def _same_site(url, domain):
    host = (urlsplit(url).hostname or "").lower()
    host = host[4:] if host.startswith("www.") else host
    return host == domain or host.endswith("." + domain)


def page_links(html, page_url, domain):
    """Same-domain links on a page as ``[(normalized_url, looks_useful)]``."""
    soup = BeautifulSoup(html, "html.parser")
    links = {}
    for a in soup.find_all("a", href=True):
        href = a["href"].strip()
        if not href or href.lower().startswith(("mailto:", "tel:", "javascript:", "#")):
            continue
        url = normalize_url(urljoin(page_url, href))
        if not url or not _same_site(url, domain) or SKIP_EXTENSIONS.search(urlsplit(url).path):
            continue
        text = a.get_text(" ") or ""
        useful = _useful_url(url) or bool(LINK_WORDS.search(text) and len(text.split()) <= MAX_LINK_WORDS)
        links[url] = links.get(url, False) or useful
    return list(links.items())


def _merge(emails, entry):
    old = emails.get(entry["email"])
    if old is None:
        emails[entry["email"]] = entry
        return
    if CONF_ORDER[entry["confidence"]] > CONF_ORDER[old["confidence"]]:
        old["confidence"], old["foundOn"] = entry["confidence"], entry["foundOn"]
    old["name"] = old["name"] or entry["name"]
    old["role"] = old["role"] or entry["role"]
    old.setdefault("_src", set()).update(entry.get("_src", ()))


def _path_depth(url):
    return len([p for p in urlsplit(url).path.split("/") if p])


def _useful_url(url):
    """A contact/about/careers-like path. A long slug is an article that only mentions the word."""
    return any(LINK_WORDS.search(part) and len(re.split(r"[-_+]|%20", part)) <= MAX_LINK_WORDS
               for part in urlsplit(url).path.split("/"))


class _Robots:
    """robots.txt rules for one site (everything is allowed when the file cannot be read)."""

    def __init__(self, fetcher, base):
        self.parser, self.sitemaps, self.stop_error = None, [], None
        try:
            text = fetcher.get(urljoin(base, "/robots.txt"))
        except RateLimited as exc:
            self.stop_error = str(exc)
            return
        except HttpError:
            return
        self.parser = RobotFileParser()
        self.parser.parse(text.splitlines())
        self.sitemaps = list(self.parser.site_maps() or [])

    def allowed(self, url):
        return self.parser is None or self.parser.can_fetch("JobBuddy", url)


def _sitemap_urls(fetcher, domain, robots, base):
    """Up to MAX_SITEMAP_URLS same-site page URLs from the sitemap(s); a sitemap index is followed."""
    todo = robots.sitemaps[:MAX_SITEMAP_FILES] or [urljoin(base, "/sitemap.xml")]
    urls, files = [], 0
    while todo and files < MAX_SITEMAP_FILES and len(urls) < MAX_SITEMAP_URLS:
        files += 1
        try:
            xml = fetcher.get(todo.pop(0))
        except RateLimited:
            break
        except HttpError:
            continue
        for loc in re.findall(r"<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)", xml, re.I):
            url = normalize_url(loc.replace("&amp;", "&"))
            if not url or not _same_site(url, domain):
                continue
            if url.lower().endswith(".xml"):
                todo.append(url)
            elif not SKIP_EXTENSIONS.search(urlsplit(url).path) and len(urls) < MAX_SITEMAP_URLS:
                urls.append(url)
    return urls


def _crawl_scrapy(fetcher, domain, pages, max_pages):
    """``crawl()`` on Scrapy: the same seeds and order (the best page still waiting goes next), robots.txt
    honoured by Scrapy itself, sitemaps read as single requests (they do not count as pages)."""
    home = normalize_url("https://%s/" % domain)
    robots = _Robots(fetcher, home)
    if robots.stop_error:
        return {}, 0, robots.stop_error
    seeds = []

    def rank(priority, url):
        # crawl(): lower (priority, depth) first; Scrapy: higher first
        return -(priority * 100 + _path_depth(url))

    def push(url, priority, into):
        url = normalize_url(url) if url else None
        if url and _same_site(url, domain) and robots.allowed(url):
            into.append((url, rank(priority, url)))  # the crawler reads each page once

    for page in pages:
        push(page, 0, seeds)
    push(home, 0, seeds)
    for path in PAGE_PATHS:
        push(urljoin(home, path), 2, seeds)
    for url in _sitemap_urls(fetcher, domain, robots, home):
        push(url, 1 if _useful_url(url) else 3, seeds)

    emails = {}

    def on_page(url, html):
        for entry in extract_emails(html, url, domain):
            _merge(emails, entry)
        follow = []
        for link, useful in page_links(html, url, domain):
            push(link, 1 if useful else 3, follow)
        return follow

    result = crawler.crawl(seeds, on_page, max_pages=max_pages, budget=CRAWL_BUDGET_SECONDS, one_by_one=True)
    log.info("site crawl of %s (Scrapy): %d addresses; %s", domain, len(emails), result.summary())
    error = result.last_error
    return emails, result.pages_ok, str(error) if error else None


def crawl(fetcher, domain, pages, max_pages):
    """Visit up to ``max_pages`` pages. Returns ``(emails dict, pages_ok, last_error)``.

    Honours robots.txt. Order: given pages and the home page, then pages that look useful (by path
    keywords, then shallower first), then the guessed fixed paths. robots.txt and sitemaps do not
    count against the page cap.
    """
    if crawler.use_scrapy(fetcher):
        return _crawl_scrapy(fetcher, domain, pages, max_pages)
    home = normalize_url("https://%s/" % domain)
    robots = _Robots(fetcher, home)
    if robots.stop_error:
        return {}, 0, robots.stop_error
    # frontier entries: (priority, path depth, order, url); lower is visited first
    frontier, best, counter = [], {}, [0]

    def push(url, priority):
        url = normalize_url(url) if url else None
        if not url or not _same_site(url, domain):
            return
        rank, key = (priority, _path_depth(url)), crawler.page_key(url)
        # a page guessed or listed earlier moves up when a page links to it as a better one
        if key not in best or rank < best[key]:
            best[key] = rank
            frontier.append(rank + (counter[0], url))
            counter[0] += 1

    for page in pages:
        push(page, 0)
    push(home, 0)
    for path in PAGE_PATHS:
        push(urljoin(home, path), 2)
    for url in _sitemap_urls(fetcher, domain, robots, home):
        push(url, 1 if _useful_url(url) else 3)

    emails, ok_pages, last_error, fetched = {}, 0, None, 0
    while frontier and fetched < max_pages:
        frontier.sort()
        url = frontier.pop(0)[3]
        if best[crawler.page_key(url)] == DONE or not robots.allowed(url):
            continue
        best[crawler.page_key(url)] = DONE
        fetched += 1
        try:
            html = fetcher.get(url)
        except RateLimited as exc:
            last_error = str(exc)
            break
        except HttpError as exc:
            last_error = str(exc)
            continue
        ok_pages += 1
        for entry in extract_emails(html, url, domain):
            _merge(emails, entry)
        for link, useful in page_links(html, url, domain):
            push(link, 1 if useful else 3)
    return emails, ok_pages, last_error


def _addresses_in(text, domain):
    """Company-domain addresses in free text (titles, snippets), obfuscation undone."""
    out = []
    for m in EMAIL_RE.finditer(_deobfuscate(text)):
        email = m.group(0).strip(".,;:()<>[]").lower()
        host = email.rpartition("@")[2]
        if not is_junk(email, domain) and not search.is_blocked_domain(host) and email not in out:
            out.append(email)
    return out


def _verify(domain, locals_, groups, verifier):
    try:
        return (verifier or guess.default_verifier).verify(domain, locals_, groups)
    except Exception:  # a failed check must never fail the scrape
        return {"status": "error", "catchAll": False, "verified": [], "checked": 0}


def _mx_status(domain, verifier):
    try:
        return (verifier or guess.default_verifier).mx(domain)
    except Exception:
        return "unknown"


def _check_mx(found, verifier):
    """Set ``mx`` on every entry and drop addresses whose domain cannot receive mail."""
    status = {}
    for email in list(found):
        host = email.rpartition("@")[2]
        if host not in status:
            status[host] = _mx_status(host, verifier)
        if status[host] == "none":
            del found[email]
        else:
            found[email]["mx"] = status[host]


def _is_personal_local(local):
    return (not HIRING_LOCALS.match(local) and local not in GENERAL_LOCALS and local not in ROLE_LOCALS
            and bool(re.fullmatch(r"[a-z]{1,}(?:[._-][a-z]{1,})?", local)))


def _absorb(found, entry, method):
    """Add an off-site finding: new addresses get ``method``; known ones just gain a source."""
    old = found.get(entry["email"])
    if old is None:
        entry["method"], entry["verified"] = method, False
        found[entry["email"]] = entry
    else:
        _merge(found, entry)


def _look_elsewhere(pool, fetcher, searcher, company, domain, names, github_token, clock, mapped):
    """Start every lookup outside the company's site, side by side; returns ``{source: future}``."""
    lookups = {
        "websearch": lambda: search.find_emails(searcher, company, domain, names, guess, _addresses_in),
        # archived copies of the site: the site itself is not contacted
        "commoncrawl": lambda: commoncrawl.fetch_pages(fetcher, domain, _useful_url, clock),
        "github": lambda: github.mine(fetcher, company, domain, github_token, clock),
        # for a company that came without its domain, the website lookup may have asked the map already
        "maps": lambda: mapped or (search.lookup_maps(fetcher, company)[1] if company else []),
    }
    for name in public_sources.SOURCES:
        lookups[name] = lambda name=name: public_sources.find(name, fetcher, company, domain, _addresses_in, clock)
    return {name: pool.submit(lookup) for name, lookup in lookups.items()}


def _is_shared_inbox(local):
    return bool(HIRING_LOCALS.match(local)) or local in GENERAL_LOCALS


def _learn_pattern(found, domain, evidence=()):
    named, unnamed = [], []
    for email, name in evidence:  # people who are not contacts, e.g. commit authors
        local = email.partition("@")[0]
        if not email.endswith("@" + domain):
            continue
        if name and pattern.matching_templates(local, name):  # a named address is strong evidence
            named.append((local, name))
        elif not name and _is_personal_local(local):
            unnamed.append(local)
    for email, e in found.items():
        local, _, host = email.partition("@")
        if host != domain:
            continue
        if e.get("name") and pattern.matching_templates(local, e["name"]):
            named.append((local, e["name"]))
        elif not e.get("name") and _is_personal_local(local):
            unnamed.append(local)
    ranking = pattern.rank(named, unnamed)
    return ranking, {"template": ranking[0][0], "probability": round(ranking[0][1], 2),
                     "observed": len(named) + len(unnamed)}


def scrape(fetcher, company, domain, pages=None, max_pages=DEFAULT_MAX_PAGES, names=None, verifier=None,
           web_search=True, searxng_url=None, clock=time.monotonic, github_token=None):
    """Find company emails; return ``{emails, pagesVisited, error, verification, website, pattern}``.

    Each email carries ``method``, ``verified``, ``mx`` (ok / unknown; addresses on domains that
    cannot receive mail are dropped), ``flags`` and a 0-100 ``score``. ``domain`` may be empty when
    ``company`` is given: the official site is looked up first (``website`` then carries it).
    ``web_search`` switches every source outside the company's site (see SOURCE_NAMES).
    """
    domain = bare_domain(domain)
    searcher = search.Searcher(search.make_backend(fetcher, searxng_url)) if web_search else None
    website, mapped = None, []
    if not domain:
        if not company or not web_search:
            raise ValueError("domain is required")
        website, mapped = search.find_website(fetcher, searcher, company)
        domain = bare_domain(website)
        if not domain:
            return {"emails": [], "pagesVisited": 0, "error": "company website not found",
                    "verification": None, "website": None, "pattern": None}
    max_pages = max(1, min(int(max_pages or DEFAULT_MAX_PAGES), 40))
    with ThreadPoolExecutor(max_workers=12, thread_name_prefix="emails") as pool:
        # all on other hosts than the site, so they run while it is crawled
        elsewhere = {} if searcher is None else _look_elsewhere(
            pool, fetcher, searcher, company, domain, names or [], github_token, clock, mapped)
        found, ok_pages, last_error = crawl(fetcher, domain, pages or [], max_pages)
    elsewhere = {name: lookup.result() for name, lookup in elsewhere.items()}
    for entry in found.values():
        entry["method"], entry["verified"] = "scraped", False

    evidence = []  # (address, name) of people who are not contacts: they show the address format
    if elsewhere:
        def seen(email, src, found_on=None, name=None, role=None, confidence="medium"):
            _absorb(found, {"email": email, "name": name, "role": role, "confidence": confidence,
                            "foundOn": found_on, "_src": {src}}, "search")

        for hit in elsewhere["websearch"]:
            seen(hit["email"], hit["foundOn"] or "search", hit["foundOn"])
        for email in elsewhere["maps"]:
            if email.endswith(("@" + domain, "." + domain)):
                seen(email, "maps")
        for url, html in elsewhere["commoncrawl"]:
            for entry in extract_emails(html, url, domain):
                entry["_src"] = {"commoncrawl:" + url}
                _absorb(found, entry, "commoncrawl")

        # GitHub: commit authors and org members give the address format and a few named people
        gh = elsewhere["github"]
        for hit in gh["contacts"]:
            seen(hit["email"], "github", None, hit["name"], hit["role"])
        evidence += gh["named"]
        names = list(dict.fromkeys((names or []) + [p["name"] for p in gh["people"]]))[:20]
        for p in gh["people"]:
            for e in found.values():
                if e.get("name") == p["name"] and not e.get("role"):
                    e["role"] = p["role"]

        for source in public_sources.SOURCES:
            for hit in elsewhere[source]:
                local = hit["email"].partition("@")[0]
                if hit["contact"] or _is_shared_inbox(local):
                    # an address left in a hiring post is there for applicants
                    seen(hit["email"], source, hit["foundOn"],
                         confidence=rate(hit["email"], source == "hackernews", "hiring"))
                else:
                    evidence.append((hit["email"], hit["name"]))
        log.info("outside the site, for %s: %s", domain, ", ".join(
            "%s %d" % (name, len(hits["named"]) if name == "github" else len(hits)) for name, hits in elsewhere.items()))

    ranking, learned = _learn_pattern(found, domain, evidence)
    top = ranking[0][0]

    # check addresses seen on the web first, then guess: hiring roles, then names in learned-format order
    seen_locals = [e.partition("@")[0] for e, v in found.items()
                   if e.endswith("@" + domain)][:8]
    candidates = guess.build_candidates(names, skip=list(found), first=seen_locals, ranking=ranking)
    verification, verified, catch_all = None, set(), False
    if candidates:
        groups = {l: p for l, p in candidates if p}
        result = _verify(domain, [l for l, _ in candidates], groups, verifier)
        verified = {"%s@%s" % (l, domain) for l in result["verified"]}
        catch_all = result["catchAll"]
        verification = {"status": result["status"], "catchAll": catch_all, "checked": result["checked"]}
    person = dict(candidates)
    for email in verified:
        local = email.partition("@")[0]
        if email in found:
            found[email]["verified"] = True
        else:
            found[email] = {"email": email, "name": person.get(local), "role": None, "foundOn": None,
                            "method": "smtp-verified", "confidence": "medium", "verified": True,
                            "_src": {"smtp"}}
    _check_mx(found, verifier)

    for email, e in found.items():
        local = email.partition("@")[0]
        e["flags"] = quality.flags(email)
        if e.get("name"):
            matches = top in pattern.matching_templates(local, e["name"])
        else:
            matches = _is_personal_local(local) and top in pattern.shape_templates(local)
        e["baseConfidence"] = e["confidence"] if e["method"] != "smtp-verified" else "medium"
        e["score"] = quality.score(e, len(e.get("_src", ())), matches, catch_all and email.endswith("@" + domain))
        e["confidence"] = quality.band(e["score"])
    for e in found.values():
        e.pop("_src", None)
        e.pop("baseConfidence", None)
    ordered = sorted(found.values(), key=lambda e: (-e["score"], e["email"]))
    error = last_error if ok_pages == 0 else None
    return {"emails": ordered, "pagesVisited": ok_pages, "error": error, "verification": verification,
            "website": website, "pattern": learned}
