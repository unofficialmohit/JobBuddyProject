import unittest

from tests.helpers import fixture  # noqa: F401  (sets sys.path)
from jobbuddy_scraper.http import Fetcher, HttpError, host_of


class FetcherTests(unittest.TestCase):
    def test_spacing_per_host_without_network(self):
        now = [100.0]
        sleeps = []

        def sleep(seconds):
            sleeps.append(round(seconds, 3))
            now[0] += seconds

        fetcher = Fetcher(min_gap=1.5, sleep=sleep, clock=lambda: now[0])
        fetcher._request = lambda url, host, headers, binary=False: "ok"  # never touches the network
        fetcher.get("https://a.com/1")
        now[0] += 0.5
        fetcher.get("https://a.com/2")   # 0.5 s since the last one -> waits the remaining 1.0 s
        fetcher.get("https://b.com/1")   # a different host is not delayed
        self.assertEqual(sleeps, [1.0])

    def test_rejects_bad_scheme(self):
        with self.assertRaises(HttpError):
            Fetcher().get("file:///etc/passwd")
        self.assertEqual(host_of("https://WWW.A.com/x"), "www.a.com")


if __name__ == "__main__":
    unittest.main()
