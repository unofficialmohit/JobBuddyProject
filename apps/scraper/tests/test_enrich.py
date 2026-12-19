import gzip
import json
import unittest

from tests.helpers import StubFetcher, page_calls
from tests.test_guess import FakeSMTP, make
from jobbuddy_scraper import commoncrawl, emails, guess, pattern, quality
from jobbuddy_scraper.http import HttpError


def quiet(accept=lambda l: False, **kw):
    return make(accept=accept, **kw)


def scrape(pages, **kw):
    if "verifier" not in kw:
        kw["verifier"] = quiet()
    kw.setdefault("web_search", False)
    fetcher = StubFetcher(pages)
    return fetcher, emails.scrape(fetcher, "Acme", "acme.dev", [], kw.pop("max_pages", 15), **kw)


class RobotsAndSitemapTests(unittest.TestCase):
    def test_robots_disallow_is_respected(self):
        fetcher, _ = scrape({
            "https://acme.dev/robots.txt": "User-agent: *\nDisallow: /contact\nDisallow: /private/",
            "https://acme.dev/": '<a href="/private/x">x</a><a href="/about">About</a>',
            "https://acme.dev/contact": "<p>a@acme.dev</p>",
        })
        calls = page_calls(fetcher.calls)
        self.assertNotIn("https://acme.dev/contact", calls)
        self.assertNotIn("https://acme.dev/private/x", calls)
        self.assertIn("https://acme.dev/about", calls)

    def test_sitemap_urls_seed_the_crawl_and_rank_by_keyword(self):
        locs = "".join("<url><loc>https://acme.dev/blog/post-%d</loc></url>" % i for i in range(30))
        sitemap = "<urlset>%s<url><loc>https://acme.dev/en/our-team</loc></url><url><loc>https://other.com/team</loc></url></urlset>" % locs
        fetcher, result = scrape({
            "https://acme.dev/robots.txt": "Sitemap: https://acme.dev/sitemap_index.xml",
            "https://acme.dev/sitemap_index.xml": "<sitemapindex><sitemap><loc>https://acme.dev/sitemap-pages.xml</loc></sitemap></sitemapindex>",
            "https://acme.dev/sitemap-pages.xml": sitemap,
            "https://acme.dev/en/our-team": "<p>Meet Jane Doe, jane.doe@acme.dev</p>",
        }, max_pages=5)
        calls = page_calls(fetcher.calls)
        self.assertEqual(len(calls), 5)
        self.assertIn("https://acme.dev/en/our-team", calls)
        self.assertNotIn("https://other.com/team", calls)
        self.assertTrue(any(e["email"] == "jane.doe@acme.dev" for e in result["emails"]))

    def test_sitemap_capped_at_200(self):
        locs = "".join("<loc>https://acme.dev/p/%d</loc>" % i for i in range(500))
        f = StubFetcher({"https://acme.dev/sitemap.xml": locs})
        robots = emails._Robots(f, "https://acme.dev/")
        self.assertEqual(len(emails._sitemap_urls(f, "acme.dev", robots, "https://acme.dev/")), 200)


class NameAttachTests(unittest.TestCase):
    def extract(self, html):
        return {e["email"]: e for e in emails.extract_emails(html, "https://acme.dev/team", "acme.dev")}

    def test_name_near_address_when_format_matches(self):
        found = self.extract("<p>Our recruiter Priya Nair can be reached at priya.nair@acme.dev</p>"
                             "<p>Press Office: press@acme.dev</p>")
        self.assertEqual(found["priya.nair@acme.dev"]["name"], "Priya Nair")
        self.assertIsNone(found["press@acme.dev"]["name"])

    def test_name_after_and_particles(self):
        found = self.extract("<p>vberg@acme.dev (Anna van der Berg)</p><p>avanderberg@acme.dev Anna van der Berg</p>")
        self.assertEqual(found["vberg@acme.dev"]["name"], None)
        self.assertEqual(found["avanderberg@acme.dev"]["name"], "Anna van der Berg")

    def test_unrelated_name_is_not_attached(self):
        found = self.extract("<p>Contact Us today: sam@acme.dev. Mary Jones works nearby.</p>")
        self.assertIsNone(found["sam@acme.dev"]["name"])

    def test_pattern_formats(self):
        for local in ("john.smith", "jsmith", "john", "johnsmith", "j.smith", "john_smith", "johns", "smith",
                      "smith.john", "john.s", "js", "smithj", "john-smith", "smithjohn"):
            self.assertTrue(pattern.matching_templates(local, "John Smith"), local)
        self.assertFalse(pattern.matching_templates("hr", "John Smith"))


class PatternTests(unittest.TestCase):
    def test_prior_order(self):
        r = pattern.rank()
        self.assertEqual([t for t, _ in r[:4]], ["{first}.{last}", "{f}{last}", "{first}", "{first}{last}"])
        self.assertAlmostEqual(sum(p for _, p in r), 1.0)

    def test_named_addresses_shift_the_ranking(self):
        r = pattern.rank(named=[("jsmith", "John Smith"), ("apatel", "Asha Patel")])
        self.assertEqual(r[0][0], "{f}{last}")
        self.assertGreater(r[0][1], 0.8)

    def test_ambiguous_credit_is_split(self):
        # "anna" for "Anna Lee" fits {first} only; "al" fits {f}{l}: single templates, no ties
        r = pattern.rank(named=[("sam", "Sam Roy")])
        self.assertEqual(r[0][0], "{first}")

    def test_unnamed_shape_is_weak_evidence(self):
        strong = pattern.rank(named=[("jsmith", "John Smith")])[0][1]
        weak = dict(pattern.rank(unnamed=["jsmith"]))["{f}{last}"]
        self.assertLess(weak, strong)
        self.assertEqual(pattern.rank(unnamed=["a.lee", "b.rao", "c.das"])[0][0], "{f}.{last}")


class LearnedOrderTests(unittest.TestCase):
    def test_guess_order_follows_learned_pattern_and_stops_at_first_verified(self):
        page = "<p>Jo Smith: jsmith@acme.dev</p><p>Ann Lee: alee@acme.dev</p>"
        v = quiet(accept=lambda l: l == "mrao")
        fetcher = StubFetcher({"https://acme.dev/": page})
        result = emails.scrape(fetcher, "Acme", "acme.dev", [], 2, ["Mina Rao"], verifier=v, web_search=False)
        self.assertEqual(result["pattern"]["template"], "{f}{last}")
        self.assertEqual(result["pattern"]["observed"], 2)
        rcpts = [r.split("@")[0] for r in FakeSMTP.instances[0].rcpts]
        self.assertEqual(rcpts[rcpts.index("mrao") + 1:], [])  # nothing probed after the hit, per person
        self.assertLess(rcpts.index("mrao"), len(rcpts))
        self.assertTrue(any(e["email"] == "mrao@acme.dev" and e["verified"] for e in result["emails"]))
        self.assertNotIn("mina.rao", rcpts)

    def test_stop_only_applies_within_a_person(self):
        v = quiet(accept=lambda l: l in ("hr", "careers"))
        _, result = scrape({"https://acme.dev/": "<p>x</p>"}, verifier=v, names=["Mina Rao"])
        self.assertEqual({e["email"] for e in result["emails"] if e["verified"]},
                         {"hr@acme.dev", "careers@acme.dev"})


class QualityTests(unittest.TestCase):
    def test_flags(self):
        self.assertEqual(quality.flags("hr@acme.dev"), ["role"])
        self.assertIn("free-mail", quality.flags("bob@gmail.com"))
        self.assertIn("disposable", quality.flags("x@mailinator.com"))
        self.assertIn("gibberish", quality.flags("x7f9q2k8d1z3@acme.dev"))
        self.assertIn("gibberish", quality.flags("bcdfghjk@acme.dev"))
        self.assertEqual(quality.flags("krzysztof.nowak@acme.dev"), [])

    def test_score_evidence(self):
        base = {"baseConfidence": "medium", "mx": "ok", "verified": False, "name": None, "flags": []}
        plain = quality.score(base, 1, False, False)
        self.assertGreater(quality.score(dict(base, verified=True), 1, False, False), plain)
        self.assertGreater(quality.score(dict(base, name="A B"), 1, True, False), plain)
        self.assertGreater(quality.score(base, 3, False, False), plain)
        self.assertLess(quality.score(base, 1, False, True), plain)  # catch-all lowers it
        self.assertLess(quality.score(dict(base, flags=["gibberish"]), 1, False, False), plain)
        self.assertEqual(quality.score(dict(base, flags=["disposable"]), 0, False, True) >= 0, True)
        self.assertLessEqual(quality.score(dict(base, verified=True, name="A B"), 9, True, False), 100)
        self.assertEqual((quality.band(50), quality.band(35), quality.band(34)), ("high", "medium", "low"))

    def test_scrape_returns_score_flags_and_confidence_band(self):
        _, result = scrape({"https://acme.dev/": "<p>Ann Lee ann.lee@acme.dev; hr@acme.dev; aq7z9x2k1m4n@acme.dev</p>"})
        by = {e["email"]: e for e in result["emails"]}
        self.assertEqual(by["ann.lee@acme.dev"]["name"], "Ann Lee")
        self.assertIn("role", by["hr@acme.dev"]["flags"])
        self.assertIn("gibberish", by["aq7z9x2k1m4n@acme.dev"]["flags"])
        for e in by.values():
            self.assertEqual(e["confidence"], quality.band(e["score"]))
            self.assertEqual(e["mx"], "ok")
            self.assertNotIn("_src", e)
        self.assertGreater(by["ann.lee@acme.dev"]["score"], by["aq7z9x2k1m4n@acme.dev"]["score"])

    def test_catch_all_lowers_score(self):
        _, normal = scrape({"https://acme.dev/": "<p>info@acme.dev</p>"})
        _, catch = scrape({"https://acme.dev/": "<p>info@acme.dev</p>"}, verifier=quiet(accept=lambda l: True))
        self.assertLess(catch["emails"][0]["score"], normal["emails"][0]["score"])


class VerifierDetailTests(unittest.TestCase):
    def test_port_25_checked_once_and_blocks_smtp(self):
        calls = []
        v = guess.Verifier(resolver=lambda d: ("ok", ["mx." + d]), smtp_factory=FakeSMTP,
                           port_check=lambda: calls.append(1) or False)
        FakeSMTP.instances = []
        self.assertEqual(v.verify("a.dev", ["hr"])["status"], "unreachable")
        self.assertEqual(v.verify("b.dev", ["hr"])["status"], "unreachable")
        self.assertEqual(len(calls), 1)
        self.assertEqual(FakeSMTP.instances, [])

    def test_port_check_expires(self):
        now, calls = [0.0], []
        v = guess.Verifier(resolver=lambda d: ("ok", []), smtp_factory=FakeSMTP, clock=lambda: now[0],
                           port_check=lambda: calls.append(1) or True)
        v.port_open()
        v.port_open()
        now[0] += guess.PORT_CHECK_TTL + 1
        v.port_open()
        self.assertEqual(len(calls), 2)

    def test_two_mx_hosts_and_starttls(self):
        v = make(hosts=("a.dev", "b.dev", "c.dev"))
        seen = []
        original = FakeSMTP.__init__

        def init(self, host, port, timeout=None, local_hostname=None):
            seen.append(host)
            if host == "a.dev":
                raise OSError("refused")
            original(self, host, port, timeout, local_hostname)
        FakeSMTP.__init__ = init
        FakeSMTP.starttls_offered = True
        try:
            r = v.verify("acme.dev", ["hr"])
        finally:
            FakeSMTP.__init__ = original
            FakeSMTP.starttls_offered = False
        self.assertEqual(seen, ["a.dev", "b.dev"])  # never a third host
        self.assertTrue(FakeSMTP.instances[0].tls)
        self.assertEqual(r["status"], "ok")

    def test_4xx_is_unknown_and_not_retried(self):
        v = make()

        class Grey(FakeSMTP):
            def rcpt(self, addr):
                self.rcpts.append(addr)
                return (451 if addr.startswith("hr@") else 550), b"later"
        v._smtp = Grey
        r = v.verify("acme.dev", ["hr"])
        self.assertEqual((r["verified"], r["checked"]), ([], 1))
        before = len(Grey.instances)
        v.verify("acme.dev", ["hr"])
        self.assertEqual(len(Grey.instances), before)  # cached, not retried


def warc(url, html):
    body = ("HTTP/1.1 200 OK\r\nContent-Type: text/html\r\n\r\n" + html).encode()
    rec = b"WARC/1.0\r\nWARC-Type: response\r\nWARC-Target-URI: " + url.encode() + b"\r\n\r\n" + body
    return gzip.compress(rec)


class CommonCrawlTests(unittest.TestCase):
    def setUp(self):
        self.blob = warc("https://acme.dev/contact", "<p>Reach Priya Nair: priya@acme.dev</p>")
        rows = [{"url": "https://acme.dev/blog/a/b/c", "filename": "crawl-data/x/1.warc.gz", "offset": "5", "length": "9"},
                {"url": "https://acme.dev/contact", "filename": "crawl-data/x/2.warc.gz", "offset": "100",
                 "length": str(len(self.blob))}]
        self.pages = {
            "https://index.commoncrawl.org/collinfo.json":
                json.dumps([{"id": "CC-MAIN-2026-01", "cdx-api": "https://index.commoncrawl.org/CC-MAIN-2026-01-index"}]),
            "https://index.commoncrawl.org/CC-MAIN-2026-01-index*": "\n".join(json.dumps(r) for r in rows),
            "https://data.commoncrawl.org/crawl-data/x/2.warc.gz|bytes=100-%d" % (99 + len(self.blob)): self.blob,
        }

    def test_fetch_ranks_and_reads_range(self):
        f = StubFetcher(self.pages)
        got = commoncrawl.fetch_pages(f, "acme.dev", emails._useful_url)
        self.assertEqual(got[0][0], "https://acme.dev/contact")  # useful path read first
        self.assertIn("priya@acme.dev", got[0][1])
        self.assertTrue(any("cdx" not in c and "filter=status:200" in c and "%2A.acme.dev" in c for c in f.calls))
        self.assertFalse(any("acme.dev/contact" in c and c.startswith("https://acme.dev") for c in f.calls))

    def test_time_box_and_errors(self):
        ticks = iter(range(0, 1000, 15))
        got = commoncrawl.fetch_pages(StubFetcher(self.pages), "acme.dev", emails._useful_url, lambda: next(ticks))
        self.assertEqual(got, [])
        self.assertEqual(commoncrawl.fetch_pages(StubFetcher(), "acme.dev", emails._useful_url), [])

    def test_scrape_uses_commoncrawl_without_touching_site_pages(self):
        f = StubFetcher(dict(self.pages, **{"https://acme.dev/": "<p>x</p>"}))
        original = emails.search.make_backend
        emails.search.make_backend = lambda fetcher, url=None: _EmptyBackend()
        try:
            r = emails.scrape(f, "Acme", "acme.dev", [], 1, verifier=quiet())
        finally:
            emails.search.make_backend = original
        e = {x["email"]: x for x in r["emails"]}["priya@acme.dev"]
        self.assertEqual((e["method"], e["name"], e["foundOn"]), ("commoncrawl", "Priya Nair", "https://acme.dev/contact"))


class _EmptyBackend:
    def search(self, query, page):
        return []


if __name__ == "__main__":
    unittest.main()
