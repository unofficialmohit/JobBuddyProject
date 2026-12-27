"""GitHub as a source of address-format evidence and of people at a company.

Three lookups, all through the polite fetcher and time-boxed:

* commit emails: public commits whose author or committer email is on the company domain give
  ``(email, name)`` pairs. They are evidence for the domain's address format, not contacts
  (unless the name itself looks like an HR person).
* the organisation's page: an address on the company domain there is a contact.
* organisation members: the public profile of up to a few members of the organisation named like
  the company; an email on the company domain is more format evidence, and a bio or company line
  that mentions recruiting / talent / HR / people turns the member into a named candidate.

Works without a token at GitHub's low anonymous limit. A 403/429 (or any rate-limit refusal) ends the
whole source for the run; every other failure just skips that request. Nothing here raises.
"""

import json
import logging
import re
import time
from urllib.parse import quote

from .http import HttpError
from .normalize import bare_domain

log = logging.getLogger("jobbuddy_scraper.github")

# ---- RULES: tweak here -----------------------------------------------------------
API = "https://api.github.com"
BUDGET_SECONDS = 15.0
PER_PAGE = 30
MAX_PROFILES = 10
HR_WORDS = re.compile(r"\b(recruit\w*|talent|hr|human resources|people (?:ops|operations|team|partner|and culture|&amp; culture|& culture)|"
                      r"hiring|headhunt\w*|staffing|sourcer|sourcing)\b", re.I)
# ---------------------------------------------------------------------------------


class _Stop(Exception):
    """Rate limited or out of time: stop the source."""


def looks_hr(text):
    return bool(HR_WORDS.search(text or ""))


def _slug(text):
    return re.sub(r"[^a-z0-9-]+", "", re.sub(r"\s+", "-", (text or "").strip().lower())).strip("-")


def _on_domain(email, domain):
    host = email.rpartition("@")[2]
    return host == domain or host.endswith("." + domain)


def _usable(email, domain):
    email = (email or "").strip().lower()
    if "@" not in email or "noreply" in email or "no-reply" in email or not _on_domain(email, domain):
        return None
    return email


class _Client:
    def __init__(self, fetcher, token, clock, budget):
        self.fetcher = fetcher
        self.clock = clock
        self.deadline = clock() + budget
        self.headers = {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}
        if token:
            self.headers["Authorization"] = "Bearer " + token

    def get(self, path):
        if self.clock() >= self.deadline:
            raise _Stop("time box reached")
        try:
            data = json.loads(self.fetcher.get(API + path, self.headers))
        except HttpError as exc:
            if exc.status in (403, 429):
                raise _Stop("rate limited")
            return None
        except ValueError:
            return None
        return data


def commit_pairs(client, domain):
    """``[(email, name)]`` from commits authored or committed with an address on ``domain``."""
    pairs = []
    for qualifier in ("committer-email", "author-email"):
        data = client.get("/search/commits?q=%s&per_page=%d" % (quote("%s:%s" % (qualifier, domain)), PER_PAGE))
        for item in (data or {}).get("items") or []:
            commit = item.get("commit") if isinstance(item, dict) else None
            if not isinstance(commit, dict):
                continue
            for who in (commit.get("author"), commit.get("committer")):
                if isinstance(who, dict):
                    email = _usable(who.get("email"), domain)
                    name = (who.get("name") or "").strip()
                    if email and name and (email, name) not in pairs:
                        pairs.append((email, name))
    return pairs


def org_people(client, domain, company):
    """``[{"login", "name", "email", "bio", "company"}]`` for public members of the matching org."""
    label = domain.split(".")[0]
    slugs = [s for s in dict.fromkeys([label, _slug(company)]) if s]
    people = []
    for slug in slugs:
        members = client.get("/orgs/%s/members?per_page=%d" % (quote(slug), PER_PAGE))
        if not isinstance(members, list):
            continue
        for m in members:
            login = m.get("login") if isinstance(m, dict) else None
            if not isinstance(login, str) or not re.fullmatch(r"[A-Za-z0-9-]+", login):
                continue
            if len(people) >= MAX_PROFILES:
                break
            profile = client.get("/users/" + login)
            if isinstance(profile, dict):
                people.append({"login": login, "name": (profile.get("name") or "").strip(),
                               "email": (profile.get("email") or "").strip().lower(),
                               "bio": profile.get("bio") or "", "company": profile.get("company") or ""})
        if people:
            break
    return people


def org_inbox(client, domain, company):
    """The address on the organisation's own page, when it is on ``domain``."""
    for slug in dict.fromkeys(s for s in (domain.split(".")[0], _slug(company)) if s):
        org = client.get("/orgs/" + quote(slug))
        email = _usable(org.get("email"), domain) if isinstance(org, dict) else None
        if email:
            return email
    return None


def mine(fetcher, company, domain, token=None, clock=time.monotonic, budget=BUDGET_SECONDS):
    """Return ``{"named": [(email, name)], "people": [{"name", "role"}], "contacts": [{"email", "name", "role"}]}``.

    ``named``: evidence for the address format. ``people``: HR-looking members, to guess addresses
    for. ``contacts``: addresses on the domain that belong to an HR-looking person, or to the
    organisation itself.
    """
    out = {"named": [], "people": [], "contacts": []}
    domain = bare_domain(domain)
    if not domain:
        return out
    client = _Client(fetcher, (token or "").strip() or None, clock, budget)
    try:
        for email, name in commit_pairs(client, domain):
            out["named"].append((email, name))
            if looks_hr(name):
                out["contacts"].append({"email": email, "name": name, "role": None})
        inbox = org_inbox(client, domain, company)
        if inbox:
            out["contacts"].append({"email": inbox, "name": None, "role": None})
        for p in org_people(client, domain, company):
            blurb = ("%s %s" % (p["bio"], p["company"])).strip()
            email = _usable(p["email"], domain)
            if email and p["name"]:
                out["named"].append((email, p["name"]))
            if p["name"] and looks_hr(blurb):
                role = (p["bio"] or p["company"]).strip()[:80]
                out["people"].append({"name": p["name"], "role": role})
                if email:
                    out["contacts"].append({"email": email, "name": p["name"], "role": role})
    except _Stop as exc:
        log.info("GitHub lookup for %s ended: %s", domain, exc)
    except Exception as exc:  # a bad response must never fail the scrape
        log.info("GitHub lookup for %s failed: %s", domain, exc.__class__.__name__)
    return out
