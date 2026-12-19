"""Guess likely hiring addresses for a company domain and check them with the mail server.

Candidates are role inboxes (hr@, careers@ ...) and, when names are known, common name patterns.
Each candidate is checked with an SMTP ``RCPT TO`` probe (no mail is ever sent). Rules:

* one connection per domain, reused for every probe, then QUIT
* a random local part is probed first: if the server accepts it the domain is catch-all and
  nothing is marked verified
* results are cached per domain for the life of the process, only ``MAX_DOMAINS_PER_HOUR``
  sessions are opened per hour in total and ``MAX_SESSIONS_PER_DOMAIN_PER_HOUR`` per domain, so the
  user's IP is not blocklisted
* port 25 blocked, no MX, DNS trouble: the outcome is a status, never an exception
"""

import logging
import secrets
import smtplib
import socket
import ssl
import threading
import time
from collections import deque

from . import pattern

log = logging.getLogger("jobbuddy_scraper.guess")

# ---- RULES: tweak here -----------------------------------------------------------
ROLE_LOCALS = ["hr", "careers", "jobs", "recruitment", "recruiting", "talent", "hiring", "people",
               "hello", "info", "contact", "sales", "support", "admin", "team", "office"]
MAX_CANDIDATES = 30
MAX_DOMAINS_PER_HOUR = 30
MAX_SESSIONS_PER_DOMAIN_PER_HOUR = 3   # SMTP sessions opened to one domain's mail server
MAX_MX_TRIES = 2
SMTP_TIMEOUT = 5.0
DNS_TIMEOUT = 5.0
PORT_CHECK_TIMEOUT = 3.0
PORT_CHECK_TTL = 900       # the answer changes when the user switches network, so it is not kept forever
PORT_CHECK_HOST = "gmail-smtp-in.l.google.com"
HELO_NAME = "jobbuddy.local"
# ---------------------------------------------------------------------------------


def _split_name(full):
    pairs = pattern.name_pairs(full)
    return pairs[0] if pairs else None


def build_candidates(names=None, skip=(), limit=MAX_CANDIDATES, first=(), ranking=None):
    """Return ``[(local, person_name_or_None)]``: ``first`` locals, then hiring roles, then name guesses.

    Name guesses follow ``ranking`` (``[(template, probability)]``, best first; the default prior
    when omitted), one person at a time in turn so every name gets its best guesses inside the cap.
    Addresses in ``skip`` (already known) are left out.
    """
    skip = {s.lower().split("@")[0] for s in skip}
    out, seen = [], set()

    def add(local, person, forced=False):
        if local and local not in seen and len(out) < limit and (forced or local not in skip):
            seen.add(local)
            out.append((local, person))

    for local in first:  # addresses already seen elsewhere go first: worth a check
        add(local, None, True)
    for local in ROLE_LOCALS:
        add(local, None)
    people = [(full.strip(), pairs[0]) for full in names or []
              if isinstance(full, str) for pairs in [pattern.name_pairs(full)] if pairs]
    for template, _ in ranking or pattern.rank():
        for full, (fst, lst) in people:
            add(pattern.render(template, fst, lst), full)
    return out


def _probe_tls_context():
    ctx = ssl.create_default_context()
    ctx.check_hostname = False  # only an address probe goes over this link; nothing secret is sent
    ctx.verify_mode = ssl.CERT_NONE
    return ctx


def default_port_check():
    """True when an outgoing connection to a well-known mail server on port 25 works."""
    try:
        socket.create_connection((PORT_CHECK_HOST, 25), timeout=PORT_CHECK_TIMEOUT).close()
        return True
    except OSError:
        return False


_RESOLVER = None
# Public resolvers used when the system has no resolver config (Android has no /etc/resolv.conf)
FALLBACK_NAMESERVERS = ["1.1.1.1", "8.8.8.8", "9.9.9.9"]


def _resolver():
    """The system resolver, or one using public nameservers when the system has none configured."""
    global _RESOLVER
    if _RESOLVER is None:
        import dns.resolver

        try:
            _RESOLVER = dns.resolver.Resolver()
        except dns.resolver.NoResolverConfiguration:
            _RESOLVER = dns.resolver.Resolver(configure=False)
            _RESOLVER.nameservers = list(FALLBACK_NAMESERVERS)
    return _RESOLVER


def resolve_mail(domain):
    """Can ``domain`` receive mail? Returns ``(status, hosts)``.

    ``ok``: it has MX records, or (RFC 5321 implicit MX) an A/AAAA record, then ``hosts`` is
    ``[domain]``. ``none``: the domain does not exist, has a null MX, or has neither MX nor address.
    ``unknown``: DNS timed out, failed or dnspython is missing.
    """
    try:
        import dns.exception
        import dns.resolver
    except ImportError:
        return "unknown", []

    resolver = _resolver()

    def ask(kind):
        try:
            return resolver.resolve(domain, kind, lifetime=DNS_TIMEOUT)
        except (dns.resolver.NoAnswer, dns.resolver.NXDOMAIN):
            return None

    try:
        answer = ask("MX")
        if answer is not None:
            records = sorted(answer, key=lambda r: r.preference)
            hosts = [str(r.exchange).rstrip(".") for r in records]
            hosts = [h for h in hosts if h]
            return ("ok", hosts) if hosts else ("none", [])  # a lone "." is a null MX: no mail accepted
        for kind in ("A", "AAAA"):
            if ask(kind) is not None:
                return "ok", [domain]
        return "none", []
    except dns.exception.DNSException as exc:  # timeout, SERVFAIL, no nameservers, no network
        log.info("DNS lookup for %s failed: %s", domain, exc.__class__.__name__)
        return "unknown", []


class Verifier:
    """Checks candidate addresses. ``resolver`` and ``smtp_factory`` are injectable for tests."""

    def __init__(self, resolver=resolve_mail, smtp_factory=smtplib.SMTP, clock=time.time,
                 max_domains_per_hour=MAX_DOMAINS_PER_HOUR, port_check=default_port_check,
                 max_sessions_per_domain=MAX_SESSIONS_PER_DOMAIN_PER_HOUR):
        self._resolver = resolver
        self._smtp = smtp_factory
        self._clock = clock
        self._cap = max_domains_per_hour
        self._domain_cap = max_sessions_per_domain
        self._sessions = {}   # domain -> deque of times its mail server was contacted
        self._lock = threading.Lock()
        self._cache = {}      # domain -> {"state": str, "catchAll": bool, "results": {local: bool|None}}
        self._started = deque()  # times at which domains were probed
        self._mail = {}       # domain -> (status, hosts), definite answers only
        self._port_check = port_check
        self._port = None     # (open?, checked_at)

    def mail(self, domain):
        """``(status, hosts)`` from DNS for ``domain``: ok / none / unknown. Cached; no SMTP involved."""
        domain = domain.lower()
        if domain in self._mail:
            return self._mail[domain]
        try:
            result = self._resolver(domain)
        except Exception:
            return "unknown", []
        if result[0] != "unknown":  # a DNS hiccup is retried next time
            self._mail[domain] = result
        return result

    def port_open(self):
        """Is outgoing port 25 usable? Checked once and kept for PORT_CHECK_TTL seconds."""
        now = self._clock()
        if self._port is None or now - self._port[1] > PORT_CHECK_TTL:
            try:
                ok = bool(self._port_check())
            except Exception:
                ok = False
            self._port = (ok, now)
            if not ok:
                log.info("outgoing port 25 looks blocked: address checks are skipped")
        return self._port[0]

    def mx(self, domain):
        return self.mail(domain)[0]

    def _take_slot(self, domain):
        now = self._clock()
        while self._started and now - self._started[0] > 3600:
            self._started.popleft()
        recent = self._sessions.setdefault(domain, deque())
        while recent and now - recent[0] > 3600:
            recent.popleft()
        if len(self._started) >= self._cap or len(recent) >= self._domain_cap:
            return False
        self._started.append(now)
        recent.append(now)
        return True

    def verify(self, domain, locals_, groups=None):
        """Probe ``locals_`` at ``domain``.

        Returns ``{"status", "catchAll", "verified": [local...], "checked": int}``. Status is one of
        ``ok``, ``catch-all``, ``no-mx``, ``unreachable`` (port 25 blocked or refused),
        ``dns-error``, ``rate-limited``. ``groups`` maps a local part to a group key (a person): once
        one address of a group is confirmed the group's remaining candidates are not probed.
        """
        domain = domain.lower()
        locals_ = list(dict.fromkeys(l.lower() for l in locals_))[:MAX_CANDIDATES]
        with self._lock:  # one domain probe at a time: keeps the hourly cap and the cache simple
            entry = self._cache.get(domain)
            if entry and entry["state"] in ("no-mx", "unreachable", "catch-all"):
                return self._report(entry, locals_)
            todo = [l for l in locals_ if not entry or l not in entry["results"]]
            if todo:
                if not self.port_open():
                    return {"status": "unreachable", "catchAll": False, "verified": [], "checked": 0}
                if not self._take_slot(domain):
                    log.info("address check for %s skipped: hourly domain cap reached", domain)
                    return {"status": "rate-limited", "catchAll": False, "verified": [], "checked": 0}
                entry = self._probe(domain, todo, entry, groups or {})
                self._cache[domain] = entry
            return self._report(entry, locals_)

    @staticmethod
    def _report(entry, locals_):
        if entry["state"] == "catch-all":
            return {"status": "catch-all", "catchAll": True, "verified": [], "checked": 0}
        if entry["state"] in ("no-mx", "unreachable", "dns-error"):
            return {"status": entry["state"], "catchAll": False, "verified": [], "checked": 0}
        done = [l for l in locals_ if l in entry["results"]]
        return {"status": "ok", "catchAll": False,
                "verified": [l for l in done if entry["results"][l] is True], "checked": len(done)}

    def _probe(self, domain, todo, entry, groups):
        results = dict(entry["results"]) if entry else {}
        mail_status, hosts = self.mail(domain)
        if mail_status != "ok":
            return {"state": "no-mx" if mail_status == "none" else "dns-error", "catchAll": False,
                    "results": results}
        conn = None
        for host in hosts[:MAX_MX_TRIES]:
            try:
                conn = self._smtp(host, 25, timeout=SMTP_TIMEOUT, local_hostname=HELO_NAME)
                break
            except (OSError, smtplib.SMTPException) as exc:
                log.info("cannot reach %s:25 (%s)", host, exc.__class__.__name__)
        if conn is None:
            return {"state": "unreachable", "catchAll": False, "results": results}
        try:
            conn.ehlo(HELO_NAME)
            if conn.has_extn("starttls"):  # encrypt when offered; a failure is not fatal
                try:
                    conn.starttls(context=_probe_tls_context())
                    conn.ehlo(HELO_NAME)
                except (OSError, ssl.SSLError, smtplib.SMTPException) as exc:
                    log.info("STARTTLS for %s not used: %s", domain, exc.__class__.__name__)
            code, _ = conn.mail("")  # null sender: no real address is used
            if code != 250:
                return {"state": "unreachable", "catchAll": False, "results": results}
            if not results:  # catch-all check once per domain, before any real guess
                code, _ = conn.rcpt("jb-%s@%s" % (secrets.token_hex(6), domain))
                if code in (250, 251):
                    return {"state": "catch-all", "catchAll": True, "results": results}
            done_groups = {groups[l] for l, ok in results.items() if ok is True and l in groups}
            for local in todo:
                if local in groups and groups[local] in done_groups:
                    continue  # this person already has a confirmed address
                code, _ = conn.rcpt("%s@%s" % (local, domain))
                results[local] = True if code in (250, 251) else (False if 500 <= code < 600 else None)  # 4xx: greylisted/unknown, not retried
                if results[local] is True and local in groups:
                    done_groups.add(groups[local])
        except (OSError, smtplib.SMTPException) as exc:
            log.info("address check for %s stopped: %s", domain, exc.__class__.__name__)
            for local in todo:
                results.setdefault(local, None)
        finally:
            try:
                conn.quit()
            except (OSError, smtplib.SMTPException):
                pass
        return {"state": "ok", "catchAll": False, "results": results}


default_verifier = Verifier()
