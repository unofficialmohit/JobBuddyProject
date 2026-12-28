"""The Scrapy crawl engine, against a small local web server. Skipped when Scrapy is not installed."""

import gzip
import json
import ssl
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest import mock

from jobbuddy_scraper import crawler, emails
from jobbuddy_scraper.http import Blocked, Fetcher, HttpError, RateLimited
from jobbuddy_scraper.jobs import careers

SITE = {
    "/robots.txt": (200, "User-agent: *\nDisallow: /private\n"),
    "/": (200, "<a href='/about'>About</a> <a href='/private/x'>secret</a> <a href='/about'>again</a>"),
    "/about": (200, "<p>Write to jobs@acme.test</p><a href='/team'>Team</a>"),
    "/team": (200, "<p>team</p>"),
    "/private/x": (200, "<p>should not be read</p>"),
    "/careers": (200, "<h1>Careers</h1><a href='/open-positions'>View all jobs</a>"),
    "/open-positions": (200, "<a href='https://jobs.lever.co/acme/0a1b2c3d-1111-2222-3333-444455556666'>"
                             "Senior Frontend Engineer</a>"),
    "/huge": (200, "<p>jobs</p>" + "x" * 300_000),
    "/slow-down": (429, "too many"),
    "/no-bots": (403, "forbidden"),
}


class _Handler(BaseHTTPRequestHandler):
    hits = []

    def do_GET(self):
        self.hits.append(self.path)
        status, body = SITE.get(self.path, (404, "missing"))
        data = body.encode()
        zipped = self.path == "/huge"
        data = gzip.compress(data) if zipped else data
        self.send_response(status)
        if zipped:
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Content-Type", "text/plain" if self.path.endswith(".txt") else "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


@unittest.skipUnless(crawler.available(), "Scrapy is not installed")
class CrawlerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.base = "http://127.0.0.1:%d" % cls.server.server_address[1]
        # no politeness pause against the local server
        cls.patch = mock.patch.dict(crawler.SETTINGS, {"DOWNLOAD_DELAY": 0, "RANDOMIZE_DOWNLOAD_DELAY": False})
        cls.patch.start()

    @classmethod
    def tearDownClass(cls):
        cls.patch.stop()
        cls.server.shutdown()

    def setUp(self):
        _Handler.hits.clear()

    def test_follows_links_honours_robots_and_skips_repeats(self):
        pages = []

        def on_page(url, html):
            pages.append(url.replace(self.base, ""))
            return [self.base + "/about", self.base + "/private/x", self.base + "/team"]

        result = crawler.crawl([self.base + "/"], on_page, max_pages=10, budget=20)
        self.assertEqual(sorted(pages), ["/", "/about", "/team"])
        self.assertNotIn("/private/x", _Handler.hits)
        self.assertEqual(result.pages_ok, 3)

    def test_one_by_one_puts_a_good_link_before_worse_seeds(self):
        read = []

        def on_page(url, html):
            read.append(url.replace(self.base, ""))
            return [(self.base + "/team", 5)] if url.endswith("/about") else []

        seeds = [(self.base + p, prio) for p, prio in (("/about", 9), ("/careers", 5), ("/", 1), ("/open-positions", 1))]
        result = crawler.crawl(seeds, on_page, max_pages=3, budget=20, one_by_one=True)
        self.assertEqual(read, ["/about", "/careers", "/team"])  # same rank: first come, first read
        self.assertEqual(result.requested, 3)

    def test_one_by_one_moves_a_page_up_when_it_is_linked_as_a_better_one(self):
        read = []

        def on_page(url, html):
            read.append(url.replace(self.base, ""))
            return [(self.base + "/team", 5), (self.base + "/", 99)]

        crawler.crawl([(self.base + "/", 9), (self.base + "/careers", 3), (self.base + "/team", 1)], on_page,
                      max_pages=9, budget=20, one_by_one=True)
        self.assertEqual(read, ["/", "/team", "/careers"])

    def test_one_by_one_goes_on_after_a_failed_or_forbidden_page(self):
        read = []
        seeds = [(self.base + p, prio) for p, prio in (("/missing", 9), ("/no-bots", 8), ("/private/x", 7), ("/team", 1))]
        crawler.crawl([("http://127.0.0.1:1/", 10)] + seeds, lambda url, html: read.append(url) or [], max_pages=9,
                      budget=20, one_by_one=True)
        self.assertEqual(read, [self.base + "/team"])

    def test_works_without_source_code(self):
        # the Android build ships .pyc files only: nothing may need the callbacks' source
        with mock.patch("inspect.getsource", side_effect=OSError("could not get source code")):
            result = crawler.crawl([self.base + "/about"], lambda url, html: [], max_pages=2, budget=20)
        self.assertEqual(result.pages_ok, 1)

    def test_a_page_over_the_size_limit_is_not_reported_as_robots(self):
        with mock.patch.dict(crawler.SETTINGS, {"DOWNLOAD_MAXSIZE": 100_000}):
            result = crawler.crawl([self.base + "/huge"], lambda url, html: [], max_pages=2, budget=20)
        self.assertEqual((result.pages_ok, result.robots_blocked), (0, 0))
        self.assertIn("too big to read", str(result.last_error))
        result = crawler.crawl([self.base + "/huge"], lambda url, html: [], max_pages=2, budget=20)
        self.assertEqual(result.pages_ok, 1)
        result = crawler.crawl([self.base + "/private/x"], lambda url, html: [], max_pages=2, budget=20)
        self.assertEqual(result.robots_blocked, 1)

    def test_page_cap(self):
        result = crawler.crawl([self.base + "/", self.base + "/about", self.base + "/team"],
                               lambda url, html: [], max_pages=2, budget=20)
        self.assertEqual(result.pages_ok, 2)

    def test_429_stops_and_403_is_blocked(self):
        result = crawler.crawl([self.base + "/slow-down"], lambda u, h: [], max_pages=3, budget=20, robots=False)
        self.assertIsInstance(result.rate_limited, RateLimited)
        result = crawler.crawl([self.base + "/no-bots"], lambda u, h: [], max_pages=3, budget=20, robots=False)
        self.assertIsInstance(result.errors[0], Blocked)

    def test_career_page_follows_its_jobs_link(self):
        jobs = careers.search(Fetcher(), {"careerPages": [self.base + "/careers"], "keywords": [], "limit": 10})
        self.assertEqual([j["title"] for j in jobs], ["Senior Frontend Engineer"])

    def test_career_pages_report_the_error_when_nothing_was_read(self):
        with self.assertRaises(RateLimited):
            careers.search(Fetcher(), {"careerPages": [self.base + "/slow-down"], "keywords": [], "limit": 10})

    def test_company_site_crawl_finds_addresses(self):
        # the crawl starts from https://<domain>/: point it at the local server instead
        local = lambda url: url and url.replace("https://acme.test", self.base)  # noqa: E731
        real = emails.normalize_url
        with mock.patch.object(emails, "normalize_url", lambda u: local(real(u))), \
                mock.patch.object(emails, "_same_site", lambda url, domain: url.startswith(self.base)), \
                mock.patch.object(emails, "_sitemap_urls", lambda *a: []):
            found, pages_ok, error = emails.crawl(Fetcher(), "acme.test", [], 10)
        self.assertIn("jobs@acme.test", found)
        self.assertGreaterEqual(pages_ok, 2)
        self.assertNotIn("/private/x", _Handler.hits)

    def test_a_career_page_is_read_against_robots_only_when_asked(self):
        params = {"careerPages": [self.base + "/private/x"], "keywords": [], "limit": 10}
        with self.assertRaisesRegex(HttpError, "robots.txt"):
            careers.search(Fetcher(), params)
        self.assertNotIn("/private/x", _Handler.hits)
        self.assertEqual(careers.search(Fetcher(), dict(params, ignoreRobots=True)), [])  # read, no openings
        self.assertIn("/private/x", _Handler.hits)

    def test_a_single_page_that_gives_nothing_to_read_is_a_failure(self):
        params = {"careerPages": [self.base + "/private/x"], "keywords": [], "limit": 10}
        with self.assertRaisesRegex(HttpError, "robots.txt"):
            careers.search(Fetcher(), params)
        # read, but without openings: a result, not a failure
        self.assertEqual(careers.search(Fetcher(), dict(params, careerPages=[self.base + "/team"])), [])


class _EchoHandler(BaseHTTPRequestHandler):
    """Answers each path in one way a real service might."""

    def _send(self, status, body=b"", **headers):
        self.send_response(status)
        for name, value in headers.items():
            self.send_header(name.replace("_", "-"), value)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/headers":
            self._send(200, json.dumps(dict(self.headers.items())).encode(), Content_Type="application/json")
        elif path == "/gzip":
            self._send(200, gzip.compress("héllo".encode()), Content_Type="text/html; charset=utf-8",
                       Content_Encoding="gzip")
        elif path == "/latin":
            self._send(200, "héllo".encode("latin-1"), Content_Type="text/html; charset=iso-8859-1")
        elif path == "/archive":  # a byte range of a .gz file: must arrive as it is
            self._send(206, gzip.compress(b"record"), Content_Encoding="gzip")
        elif path == "/big":
            self._send(200, b"x" * (3 * 1024 * 1024), Content_Type="text/plain")
        elif path == "/moved":
            self._send(302, Location="/headers")
        elif path == "/moved-away":  # another host: the token must not follow
            self._send(302, Location="http://localhost:%d/headers" % self.server.server_address[1])
        else:
            self._send(int(path[1:]) if path[1:].isdigit() else 404)

    def log_message(self, *args):
        pass


@unittest.skipUnless(crawler.available(), "Scrapy is not installed")
class SingleRequestTest(unittest.TestCase):
    """Every case runs with the plain fetcher and with Scrapy: the callers must not see a difference."""

    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), _EchoHandler)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.base = "http://127.0.0.1:%d" % cls.server.server_address[1]
        cls.plain = Fetcher(min_gap=0, timeout=5)
        cls.scrapy = crawler.ScrapyFetcher(min_gap=0, timeout=5)

    @classmethod
    def tearDownClass(cls):
        cls.scrapy.close()
        cls.server.shutdown()

    def each(self):
        for fetcher in (self.plain, self.scrapy):
            with self.subTest(type(fetcher).__name__):
                yield fetcher

    def test_sends_the_callers_headers_over_the_defaults(self):
        for f in self.each():
            sent = {k.lower(): v for k, v in json.loads(f.get(self.base + "/headers?q=%22a+b%22",
                                                              {"Accept": "application/json", "X-Test": "1"})).items()}
            self.assertEqual((sent["accept"], sent["x-test"], sent["accept-encoding"]), ("application/json", "1", "gzip"))
            self.assertIn("Mozilla", sent["user-agent"])

    def test_reads_gzip_and_the_declared_charset(self):
        for f in self.each():
            self.assertEqual(f.get(self.base + "/gzip"), "héllo")
            self.assertEqual(f.get(self.base + "/latin"), "héllo")

    def test_an_archive_range_stays_compressed(self):
        for f in self.each():
            blob = f.get_bytes(self.base + "/archive", {"Range": "bytes=0-9"})
            self.assertEqual(gzip.decompress(blob), b"record")

    def test_cuts_a_long_body(self):
        for f in self.each():
            self.assertEqual(len(f.get(self.base + "/big")), 2 * 1024 * 1024)

    def test_statuses_become_the_same_errors(self):
        for f in self.each():
            for path, kind in (("/429", RateLimited), ("/403", Blocked), ("/404", HttpError), ("/500", HttpError)):
                with self.assertRaises(kind) as caught:
                    f.get(self.base + path)
                self.assertEqual(caught.exception.status, int(path[1:]))

    def test_an_unreachable_host_is_a_network_error(self):
        for f in self.each():
            with self.assertRaisesRegex(HttpError, "Network error from 127.0.0.1") as caught:
                f.get("http://127.0.0.1:1/")
            self.assertIsNone(caught.exception.status)

    def test_follows_redirects_without_taking_the_token_to_another_host(self):
        token = {"Authorization": "Bearer t"}
        for f in self.each():
            self.assertIn("Bearer t", f.get(self.base + "/moved", token))
        self.assertNotIn("Bearer t", self.scrapy.get(self.base + "/moved-away", token))

    def https_server(self):
        """An HTTPS server for "localhost" with a certificate nobody signed; returns (port, certificate as PEM)."""
        server = ThreadingHTTPServer(("127.0.0.1", 0), _EchoHandler)
        pem_text = _self_signed("localhost")
        with tempfile.NamedTemporaryFile(suffix=".pem") as pem:
            pem.write(pem_text)
            pem.flush()
            context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            context.load_cert_chain(pem.name)
        server.socket = context.wrap_socket(server.socket, server_side=True)
        server.handle_error = lambda *a: None
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.shutdown)
        return server.server_address[1], pem_text[pem_text.index(b"-----BEGIN CERTIFICATE"):].decode()

    def test_refuses_an_untrusted_certificate(self):
        port, _ = self.https_server()
        for f in self.each():
            with self.assertRaisesRegex(HttpError, "certificate verify failed"):
                f.get("https://localhost:%d/headers" % port)

    def test_trusts_what_python_trusts_and_still_checks_the_name(self):
        # on Android only Python's ssl module knows the list of roots
        port, certificate = self.https_server()
        roots = ssl.create_default_context(cadata=certificate)
        with mock.patch("ssl.create_default_context", return_value=roots):
            fetcher = crawler.ScrapyFetcher(min_gap=0, timeout=5)
            self.addCleanup(fetcher.close)
            self.assertIn("Mozilla", fetcher.get("https://localhost:%d/headers" % port))
        with self.assertRaises(HttpError):  # the certificate is for localhost
            fetcher.get("https://127.0.0.1:%d/headers" % port)

    def test_the_block_hands_out_scrapy_and_closes_it(self):
        with crawler.scrapy_requests(Fetcher(min_gap=0)) as web:
            self.assertIsInstance(web, crawler.ScrapyFetcher)
            self.assertEqual(web.get(self.base + "/latin"), "héllo")
        with self.assertRaises(HttpError):
            web.get(self.base + "/latin")
        with mock.patch.object(crawler, "ScrapyFetcher", side_effect=RuntimeError("no")):
            plain = Fetcher()
            with crawler.scrapy_requests(plain) as web:
                self.assertIs(web, plain)


def _self_signed(name):
    """A key and certificate nobody signed, as PEM (cryptography comes with Scrapy)."""
    import datetime

    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import ec

    key = ec.generate_private_key(ec.SECP256R1())
    who = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME, name)])
    now = datetime.datetime.now(datetime.timezone.utc)
    cert = (x509.CertificateBuilder().subject_name(who).issuer_name(who).public_key(key.public_key())
            .serial_number(1).not_valid_before(now - datetime.timedelta(days=1))
            .not_valid_after(now + datetime.timedelta(days=1))
            .add_extension(x509.SubjectAlternativeName([x509.DNSName(name)]), False)
            .add_extension(x509.BasicConstraints(ca=True, path_length=None), True).sign(key, hashes.SHA256()))
    return (key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                              serialization.NoEncryption()) + cert.public_bytes(serialization.Encoding.PEM))


class FallbackTest(unittest.TestCase):
    def test_fakes_and_the_switch_keep_the_plain_fetcher(self):
        class Fake:
            def get(self, url, headers=None):
                return ""
        self.assertFalse(crawler.use_scrapy(Fake()))
        with mock.patch.dict("os.environ", {"JOBBUDDY_SCRAPY": "0"}):
            self.assertFalse(crawler.use_scrapy(Fetcher()))
            self.assertEqual(crawler.status()["scrapy"], False)


if __name__ == "__main__":
    unittest.main()
