import smtplib
import unittest

from tests.helpers import StubFetcher, fixture
from jobbuddy_scraper import emails, guess


class FakeSMTP:
    """Stands in for smtplib.SMTP. ``accept`` decides which RCPT locals get 250."""
    instances = []
    accept = staticmethod(lambda local: False)
    connect_error = None

    def __init__(self, host, port, timeout=None, local_hostname=None):
        if FakeSMTP.connect_error:
            raise FakeSMTP.connect_error
        self.host, self.port, self.timeout = host, port, timeout
        self.rcpts, self.quit_called, self.mail_from = [], False, None
        FakeSMTP.instances.append(self)

    starttls_offered = False

    def ehlo(self, name=None):
        return 250, b"ok"

    def has_extn(self, name):
        return FakeSMTP.starttls_offered and name == "starttls"

    def starttls(self, context=None):
        self.tls = True
        return 220, b"go"

    def mail(self, sender):
        self.mail_from = sender
        return 250, b"ok"

    def rcpt(self, addr):
        self.rcpts.append(addr)
        return (250 if FakeSMTP.accept(addr.split("@")[0]) else 550), b"x"

    def quit(self):
        self.quit_called = True


def make(accept=lambda l: False, hosts=("mx1.acme.dev", "mx2.acme.dev"), **kw):
    FakeSMTP.instances = []
    FakeSMTP.accept = staticmethod(accept)
    FakeSMTP.connect_error = None

    def resolver(domain):
        if hosts is None:
            return "none", []
        return "ok", list(hosts)
    kw.setdefault("port_check", lambda: True)
    return guess.Verifier(resolver=resolver, smtp_factory=FakeSMTP, **kw)


class CandidateTests(unittest.TestCase):
    def test_common_mailboxes_are_covered_hiring_first(self):
        roles = guess.ROLE_LOCALS
        for local in ("hr", "careers", "jobs", "recruitment", "recruiting", "talent", "hiring", "people",
                      "hello", "info", "contact", "sales", "support", "admin", "team", "office"):
            self.assertIn(local, roles)
        self.assertLess(roles.index("hiring"), roles.index("info"))
        self.assertLess(roles.index("contact"), roles.index("sales"))
        self.assertLessEqual(len(roles), guess.MAX_CANDIDATES)

    def test_roles_first_then_names(self):
        cands = guess.build_candidates(["Zoë O'Neil"])
        locals_ = [l for l, _ in cands]
        self.assertEqual(locals_[:16], guess.ROLE_LOCALS)
        self.assertEqual(locals_[16:], ["zoe.oneil", "zoneil", "zoe", "zoeoneil", "z.oneil", "zoe_oneil",
                                        "oneil", "oneil.zoe", "zoe-oneil", "zoeo", "zoe.o", "oneilz", "zo", "oneilzoe"])
        self.assertEqual(len(cands), guess.MAX_CANDIDATES)
        self.assertEqual(dict(cands)["zoe.oneil"], "Zoë O'Neil")

    def test_skip_and_single_names(self):
        cands = guess.build_candidates(["Cher"], skip=["hr@acme.dev"])
        self.assertNotIn("hr", [l for l, _ in cands])
        self.assertEqual(len(cands), 15)  # one-word names produce no guesses

    def test_all_patterns_for_one_name(self):
        cands = guess.build_candidates(["Ann Lee"], limit=30)
        self.assertEqual([l for l, _ in cands][16:],
                         ["ann.lee", "alee", "ann", "annlee", "a.lee", "ann_lee", "lee", "lee.ann",
                          "ann-lee", "annl", "ann.l", "leea", "al", "leeann"])


class VerifierTests(unittest.TestCase):
    def test_verified_and_single_connection(self):
        v = make(accept=lambda l: l in ("hr", "careers"))
        r = v.verify("acme.dev", ["hr", "jobs", "careers"])
        self.assertEqual((r["status"], r["verified"], r["catchAll"]), ("ok", ["hr", "careers"], False))
        self.assertEqual(len(FakeSMTP.instances), 1)
        conn = FakeSMTP.instances[0]
        self.assertEqual((conn.port, conn.timeout, conn.mail_from, conn.quit_called), (25, 5.0, "", True))
        self.assertEqual(len(conn.rcpts), 4)  # random probe + 3 candidates
        self.assertTrue(conn.rcpts[0].startswith("jb-"))

    def test_catch_all_marks_nothing_verified(self):
        v = make(accept=lambda l: True)
        r = v.verify("acme.dev", ["hr", "jobs"])
        self.assertEqual((r["status"], r["verified"], r["catchAll"]), ("catch-all", [], True))
        self.assertEqual(len(FakeSMTP.instances[0].rcpts), 1)

    def test_cache_per_domain(self):
        v = make(accept=lambda l: l == "hr")
        v.verify("acme.dev", ["hr", "jobs"])
        r = v.verify("ACME.dev", ["hr", "jobs"])
        self.assertEqual(r["verified"], ["hr"])
        self.assertEqual(len(FakeSMTP.instances), 1)
        v.verify("acme.dev", ["hr", "talent"])  # one new local: reuse cache for the rest
        self.assertEqual(len(FakeSMTP.instances), 2)
        self.assertEqual(len(FakeSMTP.instances[1].rcpts), 1)

    def test_blocked_port_is_cached_status(self):
        v = make()
        FakeSMTP.connect_error = OSError("blocked")
        r = v.verify("acme.dev", ["hr"])
        self.assertEqual((r["status"], r["verified"]), ("unreachable", []))
        FakeSMTP.connect_error = None
        self.assertEqual(v.verify("acme.dev", ["hr"])["status"], "unreachable")
        self.assertEqual(FakeSMTP.instances, [])

    def test_no_mx(self):
        r = make(hosts=None).verify("nope.dev", ["hr"])
        self.assertEqual((r["status"], r["verified"]), ("no-mx", []))

    def test_hourly_cap(self):
        now = [1000.0]
        v = make(max_domains_per_hour=2, clock=lambda: now[0])
        self.assertEqual(v.verify("a.dev", ["hr"])["status"], "ok")
        self.assertEqual(v.verify("b.dev", ["hr"])["status"], "ok")
        self.assertEqual(v.verify("c.dev", ["hr"])["status"], "rate-limited")
        self.assertEqual(v.verify("a.dev", ["hr"])["status"], "ok")  # cached, no new slot
        now[0] += 3601
        self.assertEqual(v.verify("c.dev", ["hr"])["status"], "ok")

    def test_server_drops_connection(self):
        v = make()

        class Dropping(FakeSMTP):
            def rcpt(self, addr):
                if not self.rcpts:
                    self.rcpts.append(addr)
                    return 550, b"x"
                raise smtplib.SMTPServerDisconnected("gone")
        v._smtp = Dropping
        r = v.verify("acme.dev", ["hr", "jobs"])
        self.assertEqual((r["status"], r["verified"]), ("ok", []))

    def test_candidate_cap(self):
        v = make()
        v.verify("acme.dev", ["l%d" % i for i in range(40)])
        self.assertEqual(len(FakeSMTP.instances[0].rcpts), 1 + guess.MAX_CANDIDATES)


class ScrapeIntegrationTests(unittest.TestCase):
    def fetcher(self):
        return StubFetcher({"https://acme.dev/": fixture("email_home.html")})

    def test_verified_guesses_are_returned_with_method(self):
        v = make(accept=lambda l: l in ("hr", "jane.doe"))
        result = emails.scrape(self.fetcher(), "Acme", "acme.dev", [], 3, ["Jane Doe"], verifier=v, web_search=False)
        by = {e["email"]: e for e in result["emails"]}
        self.assertEqual(by["info@acme.dev"]["method"], "scraped")
        self.assertFalse(by["info@acme.dev"]["verified"])
        self.assertEqual((by["hr@acme.dev"]["method"], by["hr@acme.dev"]["verified"],
                          by["hr@acme.dev"]["confidence"]), ("smtp-verified", True, "high"))
        self.assertEqual(by["jane.doe@acme.dev"]["name"], "Jane Doe")
        self.assertNotIn("jobs@acme.dev", by)  # unverified guesses are never returned
        self.assertEqual(result["verification"]["status"], "ok")
        self.assertEqual(by["info@acme.dev"]["verified"], False)  # seen on the site, probed, not accepted
        self.assertEqual(FakeSMTP.instances[0].rcpts[1], "info@acme.dev")  # addresses already seen go first

    def test_unreachable_returns_only_scraped(self):
        v = make()
        FakeSMTP.connect_error = OSError("blocked")
        result = emails.scrape(self.fetcher(), "Acme", "acme.dev", [], 3, verifier=v, web_search=False)
        self.assertEqual([e["email"] for e in result["emails"]], ["info@acme.dev"])
        self.assertEqual(result["verification"]["status"], "unreachable")

    def test_verifier_crash_does_not_fail_scrape(self):
        class Boom:
            def verify(self, *a):
                raise RuntimeError("x")
        result = emails.scrape(self.fetcher(), "Acme", "acme.dev", [], 3, verifier=Boom(), web_search=False)
        self.assertEqual(result["verification"]["status"], "error")
        self.assertEqual(len(result["emails"]), 1)


if __name__ == "__main__":
    unittest.main()


def run_resolve(answers, domain="acme.dev", no_config=False):
    import sys
    import types
    exc = types.ModuleType("dns.exception")

    class DNSException(Exception):
        pass

    class Timeout(DNSException):
        pass

    class NoAnswer(DNSException):
        pass

    class NXDOMAIN(DNSException):
        pass

    exc.DNSException = DNSException
    res = types.ModuleType("dns.resolver")
    res.NoAnswer, res.NXDOMAIN = NoAnswer, NXDOMAIN
    names = {"NoAnswer": NoAnswer, "NXDOMAIN": NXDOMAIN, "Timeout": Timeout}

    def resolve(name, kind, lifetime=None):
        value = answers.get(kind, "NoAnswer")
        if isinstance(value, str):
            raise names[value]()
        return value

    class NoResolverConfiguration(DNSException):
        pass

    class Resolver:
        def __init__(self, configure=True):
            if configure and no_config:
                raise NoResolverConfiguration()
            self.nameservers = []

        def resolve(self, name, kind, lifetime=None):
            return resolve(name, kind, lifetime)

    res.resolve = resolve
    res.Resolver, res.NoResolverConfiguration = Resolver, NoResolverConfiguration
    pkg = types.ModuleType("dns")
    pkg.exception, pkg.resolver = exc, res
    saved = {k: sys.modules.get(k) for k in ("dns", "dns.exception", "dns.resolver")}
    sys.modules.update({"dns": pkg, "dns.exception": exc, "dns.resolver": res})
    guess._RESOLVER = None
    try:
        return guess.resolve_mail(domain)
    finally:
        guess._RESOLVER = None
        for k, v in saved.items():
            if v is None:
                sys.modules.pop(k, None)
            else:
                sys.modules[k] = v


class Rec:
    def __init__(self, pref, host):
        self.preference, self.exchange = pref, host


class ResolveMailTests(unittest.TestCase):
    def test_mx_sorted(self):
        r = run_resolve({"MX": [Rec(20, "b.acme.dev."), Rec(10, "a.acme.dev.")]})
        self.assertEqual(r, ("ok", ["a.acme.dev", "b.acme.dev"]))

    def test_null_mx_is_none(self):
        self.assertEqual(run_resolve({"MX": [Rec(0, ".")]})[0], "none")

    def test_implicit_mx_from_a_or_aaaa(self):
        self.assertEqual(run_resolve({"A": ["1.2.3.4"]}), ("ok", ["acme.dev"]))
        self.assertEqual(run_resolve({"AAAA": ["::1"]}), ("ok", ["acme.dev"]))

    def test_nothing_or_nxdomain_is_none(self):
        self.assertEqual(run_resolve({})[0], "none")
        self.assertEqual(run_resolve({"MX": "NXDOMAIN"})[0], "none")

    def test_timeout_is_unknown(self):
        self.assertEqual(run_resolve({"MX": "Timeout"})[0], "unknown")

    def test_works_without_system_resolver_config(self):
        # Android has no /etc/resolv.conf: public nameservers are used instead
        r = run_resolve({"MX": [Rec(10, "mx.acme.dev.")]}, no_config=True)
        self.assertEqual(r, ("ok", ["mx.acme.dev"]))


class MxCheckTests(unittest.TestCase):
    def verifier(self, table, counter=None):
        def resolver(domain):
            if counter is not None:
                counter.append(domain)
            return table.get(domain, ("none", []))
        return guess.Verifier(resolver=resolver, smtp_factory=FakeSMTP, port_check=lambda: True)

    def test_mx_flag_drop_and_cache(self):
        asked = []
        v = self.verifier({"acme.dev": ("ok", ["mx.acme.dev"]), "slow.dev": ("unknown", [])}, asked)
        found = {"a@acme.dev": {}, "b@acme.dev": {}, "c@gone.dev": {}, "d@slow.dev": {}}
        emails._check_mx(found, v)
        self.assertEqual(sorted(found), ["a@acme.dev", "b@acme.dev", "d@slow.dev"])
        self.assertEqual((found["a@acme.dev"]["mx"], found["d@slow.dev"]["mx"]), ("ok", "unknown"))
        self.assertEqual(asked.count("acme.dev"), 1)  # cached per domain
        v.mx("slow.dev")
        self.assertEqual(asked.count("slow.dev"), 2)  # unknown is retried, not cached

    def test_works_when_port_25_blocked(self):
        v = self.verifier({"acme.dev": ("ok", ["mx.acme.dev"])})
        FakeSMTP.connect_error = OSError("blocked")
        try:
            fetcher = StubFetcher({"https://acme.dev/": "<p>info@acme.dev</p>"})
            r = emails.scrape(fetcher, "Acme", "acme.dev", [], 2, verifier=v, web_search=False)
        finally:
            FakeSMTP.connect_error = None
        self.assertEqual([(e["email"], e["mx"]) for e in r["emails"]], [("info@acme.dev", "ok")])
        self.assertEqual(r["verification"]["status"], "unreachable")

    def test_domain_without_mail_returns_nothing(self):
        v = self.verifier({})
        fetcher = StubFetcher({"https://acme.dev/": "<p>info@acme.dev</p>"})
        r = emails.scrape(fetcher, "Acme", "acme.dev", [], 2, verifier=v, web_search=False)
        self.assertEqual(r["emails"], [])

