import json
import unittest
from urllib.parse import quote_plus

from tests.helpers import StubFetcher
from tests.test_guess import FakeSMTP, make
from jobbuddy_scraper import emails, search
from jobbuddy_scraper.http import HttpError, RateLimited

DDG_PAGE = """<html><body>
<div class="result"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample-board.com%2Fp1&rut=x">Acme hiring</a>
<a class="result__snippet">Send CV to talent [at] acme [dot] dev or sales@other.com, also me@gmail.com</a></div>
<div class="result"><a class="result__a" href="https://news.test/a">News</a>
<div class="result__snippet">Reach jane.doe@careers.acme.dev, logo@2x.png</div></div>
</body></html>"""


class FakeBackend:
    name = "fake"

    def __init__(self, pages=None, error=None):
        self.pages, self.error, self.calls = pages or {}, error, []

    def search(self, query, page):
        self.calls.append((query, page))
        if self.error:
            raise self.error
        return self.pages.get(query, [])


class BackendTests(unittest.TestCase):
    def test_ddg_parse_and_unwrap(self):
        f = StubFetcher({"https://html.duckduckgo.com/html/*": DDG_PAGE})
        items = search.DuckDuckGoBackend(f).search("q", 1)
        self.assertEqual(items[0]["url"], "https://example-board.com/p1")
        self.assertIn("talent [at]", items[0]["snippet"])
        self.assertEqual(len(items), 2)

    def test_ddg_captcha_blocks(self):
        f = StubFetcher({"https://html.duckduckgo.com/html/*": "<div class='anomaly-modal'>captcha</div>"})
        with self.assertRaises(search.Blocked):
            search.DuckDuckGoBackend(f).search("q", 1)

    def test_searxng_json(self):
        body = json.dumps({"results": [{"title": "T", "content": "C hr@acme.dev", "url": "https://x.test"}]})
        f = StubFetcher({"http://sx.local:8080/search?q=%s&format=json&pageno=2" % quote_plus("a b"): body})
        items = search.make_backend(f, "http://sx.local:8080/").search("a b", 2)
        self.assertEqual(items, [{"title": "T", "snippet": "C hr@acme.dev", "url": "https://x.test"}])

    def test_429_blocks_searcher_for_the_run(self):
        f = StubFetcher(default=RateLimited("HTTP 429", 429))
        s = search.Searcher(search.DuckDuckGoBackend(f))
        self.assertEqual(list(s.run(["a", "b", "c"])), [])
        self.assertEqual(len(f.calls), 1)
        self.assertTrue(s.blocked)

    def test_other_errors_skip_query(self):
        f = StubFetcher(default=HttpError("HTTP 500", 500))
        s = search.Searcher(search.DuckDuckGoBackend(f))
        list(s.run(["a", "b"]))
        self.assertEqual(len(f.calls), 2)
        self.assertFalse(s.blocked)


class QueryTests(unittest.TestCase):
    def test_queries_capped_and_include_names(self):
        q = search.email_queries("Acme", "acme.dev", ["Jane Doe", "Raj Rao", "Li Wei"], lambda n: ["jane.doe"])
        self.assertEqual(len(q), search.MAX_QUERIES)
        self.assertEqual(q[0], '"acme.dev" email')
        self.assertIn('"Acme" careers email', q)
        self.assertIn('"Jane Doe" "acme.dev" email', q)
        self.assertIn('"jane.doe@acme.dev"', q)


class WebsiteTests(unittest.TestCase):
    def test_resembles(self):
        self.assertTrue(search.resembles("Acme Technologies Pvt Ltd", "acme.dev"))
        self.assertTrue(search.resembles("Beta Labs", "betalabs.io"))
        self.assertTrue(search.resembles("Acme Inc", "www.acme.co.uk".replace("www.", "")))
        self.assertFalse(search.resembles("Acme", "linkedin.com"))
        self.assertFalse(search.resembles("Acme", "other.com"))
        self.assertFalse(search.resembles("Acme", "acme.glassdoor.com"))

    def test_website_via_search_skips_boards(self):
        items = [{"title": "", "snippet": "", "url": "https://www.linkedin.com/company/acme"},
                 {"title": "", "snippet": "", "url": "https://acme.dev/about"}]
        s = search.Searcher(FakeBackend({"Acme official website": items}))
        f = StubFetcher()
        self.assertEqual(search.find_website(f, s, "Acme"), ("https://acme.dev", []))
        self.assertTrue(all("clearbit" in c or c.startswith("https://acme.") for c in f.calls))  # tried first, nothing found

    def test_website_via_nominatim(self):
        place = [{"extratags": {"website": "https://www.acme.dev/", "contact:email": "Hello@acme.dev;x@gmail.com"}}]
        f = StubFetcher({"https://nominatim.openstreetmap.org/*": json.dumps(place)})
        s = search.Searcher(FakeBackend())
        self.assertEqual(search.find_website(f, s, "Acme"), ("https://www.acme.dev", ["hello@acme.dev"]))
        self.assertEqual(sum("nominatim" in c for c in f.calls), 1)

    def test_nothing_found(self):
        f = StubFetcher()
        s = search.Searcher(FakeBackend())
        self.assertEqual(search.find_website(f, s, "Acme"), (None, []))


class ScrapeSearchTests(unittest.TestCase):
    def scrape(self, backend, accept=lambda l: False, domain="acme.dev", **kw):
        fetcher = StubFetcher({"https://acme.dev/": "<p>hi</p>"})
        original = search.make_backend
        search.make_backend = lambda f, url=None: backend
        try:
            return emails.scrape(fetcher, "Acme", domain, [], 2, verifier=make(accept=accept), **kw)
        finally:
            search.make_backend = original

    def hits(self):
        return {'"acme.dev" email': [{"title": "Acme", "url": "https://dir.test/acme",
                                      "snippet": "Mail Talent [at] acme [dot] dev, bob@other.com, me@gmail.com"}]}

    def test_search_results_kept_unverified_as_medium(self):
        r = self.scrape(FakeBackend(self.hits()))
        e = {x["email"]: x for x in r["emails"]}
        self.assertEqual(list(e), ["talent@acme.dev"])
        self.assertEqual((e["talent@acme.dev"]["method"], e["talent@acme.dev"]["confidence"],
                          e["talent@acme.dev"]["verified"], e["talent@acme.dev"]["foundOn"]),
                         ("search", "medium", False, "https://dir.test/acme"))

    def test_search_results_verified_when_smtp_accepts(self):
        r = self.scrape(FakeBackend(self.hits()), accept=lambda l: l in ("talent", "hr"))
        e = {x["email"]: x for x in r["emails"]}
        self.assertEqual((e["talent@acme.dev"]["method"], e["talent@acme.dev"]["verified"],
                          e["talent@acme.dev"]["confidence"]), ("search", True, "high"))
        self.assertEqual(e["hr@acme.dev"]["method"], "smtp-verified")
        self.assertEqual(FakeSMTP.instances[0].rcpts[1], "talent@acme.dev")  # seen-on-web first

    def test_catch_all_keeps_web_hits_unverified(self):
        r = self.scrape(FakeBackend(self.hits()), accept=lambda l: True)
        self.assertEqual([(x["email"], x["verified"]) for x in r["emails"]], [("talent@acme.dev", False)])

    def test_blocked_backend_does_not_fail(self):
        backend = FakeBackend(error=search.Blocked("429"))
        r = self.scrape(backend)
        self.assertEqual(len(backend.calls), 1)
        self.assertEqual(r["emails"], [])

    def test_lookup_when_no_domain(self):
        items = [{"title": "", "snippet": "", "url": "https://acme.dev/"}]
        backend = FakeBackend({"Acme official website": items})
        r = self.scrape(backend, domain=None)
        self.assertEqual(r["website"], "https://acme.dev")
        self.assertEqual(r["pagesVisited"], 1)

    def test_no_domain_and_no_site_found(self):
        r = self.scrape(FakeBackend(), domain=None)
        self.assertEqual((r["emails"], r["website"], r["error"]), ([], None, "company website not found"))


if __name__ == "__main__":
    unittest.main()
