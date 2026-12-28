import json
import logging
import unittest
import urllib.error
import urllib.request

from tests.helpers import StubFetcher
from jobbuddy_scraper import logs, server

TOKEN = "tok-abcdef123456"


class LogBufferTests(unittest.TestCase):
    def test_cursor_paging(self):
        buf = logs.LogBuffer()
        for i in range(5):
            buf.add("info", "line %d" % i)
        page = buf.since(0)
        self.assertEqual([l["seq"] for l in page["lines"]], [1, 2, 3, 4, 5])
        self.assertEqual((page["nextAfter"], page["reset"]), (5, False))
        page = buf.since(3)
        self.assertEqual([l["message"] for l in page["lines"]], ["line 3", "line 4"])
        self.assertEqual(buf.since(5)["lines"], [])
        self.assertEqual(buf.since(5)["nextAfter"], 5)

    def test_cursor_past_the_end_means_restart(self):
        buf = logs.LogBuffer()
        buf.add("info", "fresh")
        page = buf.since(99)
        self.assertTrue(page["reset"])
        self.assertEqual([l["message"] for l in page["lines"]], ["fresh"])

    def test_clear_keeps_counting(self):
        buf = logs.LogBuffer()
        buf.add("info", "old")
        self.assertEqual(buf.clear(), {"nextAfter": 1})
        self.assertEqual(buf.since(0)["lines"], [])
        buf.add("info", "new")
        page = buf.since(1)
        self.assertEqual([(l["seq"], l["message"]) for l in page["lines"]], [(2, "new")])
        self.assertFalse(page["reset"])

    def test_keeps_only_the_newest(self):
        buf = logs.LogBuffer(capacity=3)
        for i in range(10):
            buf.add("info", str(i))
        page = buf.since(0)
        self.assertEqual([l["message"] for l in page["lines"]], ["7", "8", "9"])
        self.assertEqual(page["nextAfter"], 10)

    def test_redaction(self):
        buf = logs.LogBuffer()
        buf.add_secret(TOKEN)
        buf.add_env({"SMTP_PASSWORD": "hunter2hunter2", "PATH": "/usr/bin"})
        samples = [
            "token is %s ok" % TOKEN,
            "login with hunter2hunter2 failed",
            "password=swordfish&x=1",
            'body {"password": "swordfish"}',
            "Authorization: Bearer abc.def-ghi",
            "connect postgres://user:s3cretpw@db.example.com/app",
            "api_key=zzz999",
        ]
        for text in samples:
            buf.add("info", text)
        out = "\n".join(l["message"] for l in buf.since(0)["lines"])
        for leaked in (TOKEN, "hunter2hunter2", "swordfish", "abc.def-ghi", "s3cretpw", "zzz999"):
            self.assertNotIn(leaked, out)
        self.assertIn("db.example.com", out)
        self.assertIn(logs.MASK, out)

    def test_logging_module_and_exceptions_reach_the_buffer(self):
        logs.install(TOKEN, capture_stderr=False)
        before = logs.BUFFER.since(0)["nextAfter"]
        logging.getLogger("jobbuddy_scraper.test").warning("careful %s", TOKEN)
        try:
            raise ValueError("boom")
        except ValueError:
            logging.getLogger("jobbuddy_scraper.test").exception("it failed")
        lines = logs.BUFFER.since(before)["lines"]
        self.assertEqual(lines[0]["level"], "warn")
        self.assertNotIn(TOKEN, lines[0]["message"])
        self.assertEqual(lines[1]["level"], "error")
        self.assertIn("ValueError: boom", lines[1]["message"])


class LogsEndpointTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = server.start(0, TOKEN, lambda: StubFetcher({})).server
        cls.base = "http://127.0.0.1:%d" % cls.srv.server_address[1]

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()

    def get(self, path, token=TOKEN):
        req = urllib.request.Request(self.base + path)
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

    def test_needs_the_token(self):
        for token in (None, "wrong"):
            status, body = self.get("/v1/logs", token)
            self.assertEqual((status, body["error"]["code"]), (401, "UNAUTHORIZED"))

    def test_startup_and_request_lines_are_served_in_pages(self):
        status, page = self.get("/v1/logs?after=0")
        self.assertEqual(status, 200)
        self.assertTrue(any("listening" in l["message"] for l in page["lines"]))
        self.get("/v1/nothing-here")  # a request that is logged
        status, newer = self.get("/v1/logs?after=%d" % page["nextAfter"])
        self.assertEqual(status, 200)
        self.assertTrue(newer["lines"])
        self.assertTrue(all(l["seq"] > page["nextAfter"] for l in newer["lines"]))
        self.assertFalse(newer["reset"])
        self.assertEqual(self.get("/v1/logs?after=999999")[1]["reset"], True)

    def test_polling_is_not_logged(self):
        _, first = self.get("/v1/logs")
        self.get("/v1/health", token=None)
        self.get("/v1/logs")
        _, after = self.get("/v1/logs?after=%d" % first["nextAfter"])
        self.assertEqual(after["lines"], [])

    def test_bad_cursor(self):
        status, body = self.get("/v1/logs?after=abc")
        self.assertEqual((status, body["error"]["code"]), (400, "BAD_REQUEST"))


class ClearLogsEndpointTests(unittest.TestCase):
    """On its own server: clearing takes away the lines other tests look for."""

    def setUp(self):
        self.srv = server.start(0, TOKEN, lambda: StubFetcher({})).server
        self.addCleanup(self.srv.server_close)
        self.addCleanup(self.srv.shutdown)

    def call(self, method, token=TOKEN):
        req = urllib.request.Request("http://127.0.0.1:%d/v1/logs" % self.srv.server_address[1], method=method)
        if token:
            req.add_header("X-Scraper-Token", token)
        with urllib.request.urlopen(req, timeout=10) as resp:
            return json.loads(resp.read())

    def test_clear(self):
        with self.assertRaises(urllib.error.HTTPError) as denied:
            self.call("DELETE", token=None)
        self.assertEqual(denied.exception.code, 401)
        denied.exception.close()
        self.assertTrue(any("listening" in l["message"] for l in self.call("GET")["lines"]))
        self.assertGreater(self.call("DELETE")["nextAfter"], 0)
        self.assertFalse(any("listening" in l["message"] for l in self.call("GET")["lines"]))


if __name__ == "__main__":
    unittest.main()
