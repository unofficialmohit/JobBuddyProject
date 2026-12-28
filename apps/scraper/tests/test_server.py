import json
import platform
import unittest
import urllib.error
import urllib.request
from unittest import mock

from tests.helpers import StubFetcher, fixture
from jobbuddy_scraper import __version__, guess, server
from jobbuddy_scraper.http import RateLimited

TOKEN = "s3cret"


class ServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        def no_dns(domain):
            return "unknown", []
        cls._verifier = guess.default_verifier
        guess.default_verifier = guess.Verifier(resolver=no_dns)  # never touch DNS or port 25 in tests
        cls.fetcher = StubFetcher({
            "https://www.linkedin.com/jobs-guest/*": fixture("linkedin_search.html"),
            "https://www.naukri.com/*": RateLimited("HTTP 429 from www.naukri.com", 429, "www.naukri.com"),
            "https://acme.dev/careers": fixture("careers_jsonld.html"),
            "https://acme.dev/": fixture("email_home.html"),
        })
        thread = server.start(0, TOKEN, lambda: cls.fetcher)
        cls.srv = thread.server
        cls.base = "http://127.0.0.1:%d" % cls.srv.server_address[1]

    @classmethod
    def tearDownClass(cls):
        guess.default_verifier = cls._verifier
        cls.srv.shutdown()
        cls.srv.server_close()

    def call(self, method, path, body=None, token=TOKEN, raw=None):
        data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
        req = urllib.request.Request(self.base + path, data=data, method=method)
        req.add_header("Content-Type", "application/json")
        if token:
            req.add_header("X-Scraper-Token", token)
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                return resp.status, json.loads(resp.read())
        except urllib.error.HTTPError as exc:
            try:
                return exc.code, json.loads(exc.read())
            finally:
                exc.close()

    def test_health_needs_no_token(self):
        status, body = self.call("GET", "/v1/health", token=None)
        self.assertEqual(status, 200)
        self.assertEqual(body["ok"], True)
        self.assertEqual(body["version"], __version__)
        self.assertEqual(body["sources"], ["linkedin", "naukri", "wellfound", "careers", "builtin", "jobbank", "jobberman", "brightermonday"])
        self.assertEqual(body["emailSources"], ["website", "websearch", "maps", "commoncrawl", "github", "hackernews",
                                                "npm", "packagist", "googleplay", "europepmc", "guess"])
        self.assertEqual(body["python"], platform.python_version())
        self.assertRegex(body["startedAt"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")

    def test_token_required(self):
        for token in (None, "wrong"):
            status, body = self.call("POST", "/v1/jobs/search", {"keywords": ["x"]}, token=token)
            self.assertEqual(status, 401)
            self.assertEqual(body["error"]["code"], "UNAUTHORIZED")

    def test_bad_requests(self):
        status, body = self.call("POST", "/v1/jobs/search", raw=b"{not json")
        self.assertEqual((status, body["error"]["code"]), (400, "BAD_REQUEST"))
        status, body = self.call("POST", "/v1/jobs/search", [1, 2])
        self.assertEqual(status, 400)
        status, body = self.call("POST", "/v1/jobs/search", {"keywords": "a", "limit": "ten"})
        self.assertEqual(status, 400)
        status, body = self.call("POST", "/v1/emails/scrape", {})
        self.assertEqual(status, 400)
        status, body = self.call("POST", "/v1/nope", {})
        self.assertEqual(status, 404)

    def test_jobs_search_with_stubbed_fetcher(self):
        status, body = self.call("POST", "/v1/jobs/search", {
            "sources": ["linkedin", "naukri", "bogus", "careers", "linkedin"],
            "keywords": ["engineer", "designer"], "location": "Bangalore", "limit": 500,
            "careerPages": ["https://acme.dev/careers"],
        })
        self.assertEqual(status, 200)
        results = body["results"]
        self.assertEqual([r["source"] for r in results], ["linkedin", "naukri", "careers"])
        linkedin, naukri, careers = results
        self.assertEqual(len(linkedin["jobs"]), 2)
        self.assertIsNone(linkedin["error"])
        self.assertIsInstance(linkedin["durationMs"], int)
        self.assertEqual(naukri["jobs"], [])
        self.assertEqual(naukri["error"], "HTTP 429 from www.naukri.com")
        self.assertEqual(len(careers["jobs"]), 2)

    def test_remote_only_applies_to_the_named_sources(self):
        seen = {}

        def record(name):
            def search(fetcher, params):
                seen[name] = (params["location"], params["remote"], params.get("remoteOnly"))
                return []
            return mock.Mock(search=search)
        with mock.patch.dict(server.SOURCES, {"linkedin": record("linkedin"), "jobbank": record("jobbank")}):
            status, _ = self.call("POST", "/v1/jobs/search", {
                "sources": ["linkedin", "jobbank"], "keywords": ["x"], "location": "Pune", "remoteOnly": ["jobbank"]})
        self.assertEqual(status, 200)
        self.assertEqual(seen, {"linkedin": ("Pune", False, None), "jobbank": ("", True, True)})

    def test_parses_a_page_the_caller_opened(self):
        url = "https://acme.dev/careers"
        page = fixture("careers_jsonld.html")
        status, body = self.call("POST", "/v1/jobs/parse", {"url": url, "html": page, "keywords": ["engineer", "designer"]})
        self.assertEqual(status, 200)
        self.assertEqual(len(body["jobs"]), 2)
        self.assertIsNone(body["next"])
        landing = "<a href='/open-positions'>View all jobs</a>"
        status, body = self.call("POST", "/v1/jobs/parse", {"url": url, "html": landing, "keywords": []})
        self.assertEqual((body["jobs"], body["next"]), ([], "https://acme.dev/open-positions"))
        status, _ = self.call("POST", "/v1/jobs/parse", {"url": url})
        self.assertEqual(status, 400)

    def test_careers_skipped_without_pages(self):
        status, body = self.call("POST", "/v1/jobs/search", {"sources": ["careers"], "keywords": []})
        self.assertEqual((status, body), (200, {"results": []}))

    def test_emails_scrape(self):
        status, body = self.call("POST", "/v1/emails/scrape",
                                 {"company": "Acme", "domain": "acme.dev", "maxPages": 3})
        self.assertEqual(status, 200)
        self.assertEqual([e["email"] for e in body["emails"]], ["info@acme.dev"])
        self.assertIsNone(body["error"])
        self.assertGreaterEqual(body["pagesVisited"], 1)


class StartTests(unittest.TestCase):
    def test_start_does_not_wait_for_dns(self):
        """HTTPServer looks its own name up when it opens the port; that can take longer than the app waits."""
        with mock.patch("socket.getfqdn", side_effect=AssertionError("looked its own name up")):
            thread = server.start(0, None, lambda: StubFetcher())
        thread.server.shutdown()
        thread.server.server_close()


class NoTokenTests(unittest.TestCase):
    def test_open_when_no_token_configured(self):
        thread = server.start(0, None, lambda: StubFetcher())
        try:
            url = "http://127.0.0.1:%d/v1/jobs/search" % thread.server.server_address[1]
            req = urllib.request.Request(url, data=b'{"sources":[]}', method="POST")
            with urllib.request.urlopen(req, timeout=10) as resp:
                self.assertEqual(json.loads(resp.read()), {"results": []})
        finally:
            thread.server.shutdown()
            thread.server.server_close()


if __name__ == "__main__":
    unittest.main()
