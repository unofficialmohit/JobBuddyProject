"""Shared job shape, text cleanup and date parsing."""

import json
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

_WS = re.compile(r"\s+")


def clean_text(value):
    """Collapse whitespace; return None for empty values."""
    if value is None:
        return None
    text = _WS.sub(" ", str(value).replace("\xa0", " ")).strip()
    return text or None


def html_to_text(html_or_text):
    """Turn a (possibly HTML-encoded) description into plain text with line breaks."""
    if not html_or_text:
        return None
    from bs4 import BeautifulSoup

    soup = BeautifulSoup(str(html_or_text), "html.parser")
    for br in soup.find_all("br"):
        br.replace_with("\n")
    for tag in soup.find_all(["p", "li", "div", "h1", "h2", "h3", "h4", "ul", "ol"]):
        tag.insert_before("\n")
        tag.insert_after("\n")
    lines = [_WS.sub(" ", ln.replace("\xa0", " ")).strip() for ln in soup.get_text().split("\n")]
    text = "\n".join(ln for ln in lines if ln)
    return text or None


def domain_of(url):
    host = (urlsplit(url or "").hostname or "").lower()
    return host[4:] if host.startswith("www.") else (host or None)


def bare_domain(value):
    """'https://www.Acme.dev/x' or 'acme.dev' -> 'acme.dev'."""
    value = (value or "").strip().lower()
    if not value:
        return None
    if "//" not in value:
        value = "//" + value
    host = urlsplit(value).hostname or ""
    return host[4:] if host.startswith("www.") else (host or None)


_REL = re.compile(
    r"(\d+)\+?\s*(minute|min|hour|hr|day|week|month)s?\s*ago", re.I
)
_UNITS = {
    "minute": timedelta(minutes=1), "min": timedelta(minutes=1),
    "hour": timedelta(hours=1), "hr": timedelta(hours=1),
    "day": timedelta(days=1), "week": timedelta(weeks=1),
    "month": timedelta(days=30),
}
_FORMATS = ("%Y-%m-%d", "%b %d, %Y", "%B %d, %Y", "%d %b %Y", "%d %B %Y", "%d-%m-%Y")


def parse_date(value, now=None):
    """Parse ISO dates and relative phrases ("2 days ago", "Just now") to ISO-8601 UTC.

    Relative values are rounded down to the day. Returns None when unparseable.
    """
    text = clean_text(value)
    if not text:
        return None
    now = now or datetime.now(timezone.utc)
    if re.fullmatch(r"\d{10}|\d{13}", text):  # epoch seconds / milliseconds
        secs = int(text) / (1000 if len(text) == 13 else 1)
        return datetime.fromtimestamp(secs, timezone.utc).strftime("%Y-%m-%dT00:00:00Z")
    low = text.lower()
    if re.search(r"\b(just now|today|few (seconds|moments)|now)\b", low):
        return now.strftime("%Y-%m-%dT00:00:00Z")
    if "yesterday" in low:
        return (now - timedelta(days=1)).strftime("%Y-%m-%dT00:00:00Z")
    m = _REL.search(low)
    if m:
        when = now - _UNITS[m.group(2).lower()] * int(m.group(1))
        return when.strftime("%Y-%m-%dT00:00:00Z")
    iso = re.match(r"(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2})?))?", text)
    if iso:
        if iso.group(2):
            hhmm = iso.group(2) if len(iso.group(2)) == 8 else iso.group(2) + ":00"
            return "%sT%sZ" % (iso.group(1), hhmm)
        return iso.group(1) + "T00:00:00Z"
    stripped = re.sub(r"^(posted|date posted)[: ]+", "", text, flags=re.I)
    for fmt in _FORMATS:
        try:
            return datetime.strptime(stripped, fmt).strftime("%Y-%m-%dT00:00:00Z")
        except ValueError:
            pass
    return None


def looks_remote(*parts):
    return any(p and re.search(r"\b(remote|work from home|wfh|anywhere)\b", p, re.I) for p in parts)


def make_job(source, external_id, title, url, company=None, company_domain=None,
             location=None, remote=None, description=None, posted_at=None, salary=None):
    """Build a job in the contract's shape (all keys always present)."""
    title = clean_text(title)
    location = clean_text(location)
    if remote is None:
        if looks_remote(location, title):
            remote = True
        else:
            remote = False if location else None
    return {
        "externalId": str(external_id),
        "title": title,
        "company": clean_text(company),
        "companyDomain": company_domain,
        "location": location,
        "remote": remote,
        "url": url,
        "description": description or None,
        "postedAt": posted_at,
        "salary": clean_text(salary),
    }


def matches_keywords(job, keywords):
    if not keywords:
        return True
    hay = ((job.get("title") or "") + " " + (job.get("description") or "")).lower()
    return any(k.lower() in hay for k in keywords if k)


def slugify(text):
    return re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-")


# ---- JSON-LD helpers shared by wellfound and careers ---------------------------

def extract_jsonld_postings(soup):
    """Return every schema.org JobPosting dict found in <script type=ld+json> tags."""
    found = []

    def walk(node):
        if isinstance(node, list):
            for item in node:
                walk(item)
        elif isinstance(node, dict):
            kind = node.get("@type")
            kinds = kind if isinstance(kind, list) else [kind]
            if "JobPosting" in kinds:
                found.append(node)
            for key in ("@graph", "itemListElement", "item", "mainEntity"):
                if key in node:
                    walk(node[key])

    for tag in soup.find_all("script", type=re.compile(r"ld\+json", re.I)):
        raw = tag.string or tag.get_text()
        try:
            walk(json.loads(raw))
        except (ValueError, TypeError):
            continue
    return found


def _ld_location(posting):
    loc = posting.get("jobLocation")
    locs = loc if isinstance(loc, list) else [loc]
    names = []
    for item in locs:
        if not isinstance(item, dict):
            continue
        addr = item.get("address")
        if isinstance(addr, dict):
            bits = [addr.get("addressLocality"), addr.get("addressRegion"), addr.get("addressCountry")]
            bits = [b.get("name") if isinstance(b, dict) else b for b in bits]
            text = ", ".join(clean_text(b) for b in bits if clean_text(b))
            if text:
                names.append(text)
        elif isinstance(addr, str) and clean_text(addr):
            names.append(clean_text(addr))
    return "; ".join(names) or None


def _ld_salary(posting):
    base = posting.get("baseSalary")
    if not isinstance(base, dict):
        return None
    cur = base.get("currency") or ""
    val = base.get("value")
    if isinstance(val, dict):
        lo, hi, one = val.get("minValue"), val.get("maxValue"), val.get("value")
        unit = (val.get("unitText") or "").lower()
        if lo is not None and hi is not None:
            text = "%s %s – %s" % (cur, lo, hi)
        elif one is not None:
            text = "%s %s" % (cur, one)
        else:
            return None
        return clean_text(text + (" per %s" % unit if unit else ""))
    return None


def job_from_jsonld(source, posting, page_url, default_company=None, default_domain=None):
    title = clean_text(posting.get("title"))
    if not title:
        return None
    url = posting.get("url") or page_url
    org = posting.get("hiringOrganization")
    company = org.get("name") if isinstance(org, dict) else (org if isinstance(org, str) else None)
    company_domain = default_domain
    if isinstance(org, dict) and org.get("sameAs"):
        company_domain = domain_of(org["sameAs"]) or default_domain
    ident = posting.get("identifier")
    ext = ident.get("value") if isinstance(ident, dict) else ident
    ext = ext or url
    remote = True if str(posting.get("jobLocationType") or "").upper() == "TELECOMMUTE" else None
    return make_job(
        source, ext, title, url,
        company=company or default_company,
        company_domain=company_domain,
        location=_ld_location(posting),
        remote=remote,
        description=html_to_text(posting.get("description")),
        posted_at=parse_date(posting.get("datePosted")),
        salary=_ld_salary(posting),
    )
