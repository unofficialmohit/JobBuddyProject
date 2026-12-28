import unittest

from tests.helpers import StubFetcher, fixture, page_calls
from jobbuddy_scraper import crawler
from jobbuddy_scraper.http import HttpError, RateLimited
from jobbuddy_scraper.jobs import SOURCES, builtin, jobbank, network, sites

ROBOTS_OPEN = "User-agent: *\nDisallow:\n"


class MatchWordsTests(unittest.TestCase):
    def test_words_in_any_order_and_role_words_are_loose(self):
        match = sites.matches_words
        self.assertTrue(match({"title": "Full-Stack React Software Engineer"}, ["react developer"]))
        self.assertTrue(match({"title": "Front-End Engineer"}, ["frontend developer"]))
        self.assertTrue(match({"title": "Frontend Engineer"}, ["front end"]))
        self.assertTrue(match({"title": "C# .NET Developer"}, ["c#"]))
        self.assertTrue(match({"title": "Software Engineer"}, ["software engineer"]))
        self.assertFalse(match({"title": "Senior Java Engineer"}, ["react developer"]))
        self.assertFalse(match({"title": "Data Engineer"}, ["software engineer"]))
        self.assertFalse(match({"title": "Technical Librarian"}, ["it"]))
        self.assertTrue(match({"title": "Anything"}, []))

    def test_categories(self):
        self.assertEqual(sites.categories(["React Native developer"]), ["dev"])
        self.assertEqual(sites.categories(["Product Manager", "UX designer"]), ["design", "product"])
        self.assertEqual(sites.categories(["accountant"]), [])


class BuiltInTests(unittest.TestCase):
    def test_parse_listing(self):
        jobs = builtin.parse_listing(fixture("builtin_listing.html"), "https://builtin.com/jobs/dev-engineering")
        self.assertEqual(len(jobs), 2)
        first = jobs[0]
        self.assertEqual(first["externalId"], "111")
        self.assertEqual(first["url"], "https://builtin.com/job/full-stack-react-software-engineer/111")
        self.assertEqual(first["company"], "Acme Robotics")
        self.assertEqual(first["location"], "Austin, TX, USA")
        self.assertIs(first["remote"], True)
        self.assertIn("React", first["description"])
        self.assertIsNotNone(first["postedAt"])
        self.assertNotEqual(jobs[1]["remote"], True)

    def test_listing_urls_use_categories_not_search(self):
        urls = builtin.listing_urls({"keywords": ["react developer"], "remote": True})
        self.assertEqual(urls, ["https://builtin.com/jobs/remote/dev-engineering",
                                "https://builtin.com/jobs/remote/dev-engineering?page=2"])
        self.assertFalse(any("search=" in u for u in urls))

    def test_search_keeps_matches_and_reads_their_pages(self):
        fetcher = StubFetcher({
            "https://builtin.com/robots.txt": ROBOTS_OPEN,
            "https://builtin.com/jobs/dev-engineering": fixture("builtin_listing.html"),
            "https://builtin.com/jobs/dev-engineering?page=2": "<html></html>",
            "https://builtin.com/job/full-stack-react-software-engineer/111": fixture("builtin_job.html"),
        })
        jobs = builtin.search(fetcher, {"keywords": ["react developer"]})
        self.assertEqual([j["externalId"] for j in jobs], ["111"])
        job = jobs[0]
        self.assertIn("own its API layer", job["description"])
        self.assertIn("140", job["salary"])
        self.assertNotIn("https://builtin.com/job/mainframe-engineer/222", fetcher.calls)

    def test_robots_rules_are_honoured_without_scrapy(self):
        fetcher = StubFetcher({
            "https://builtin.com/robots.txt": "User-agent: *\nDisallow: /jobs/\n",
            "https://builtin.com/*": fixture("builtin_listing.html"),
        })
        with self.assertRaises(HttpError) as caught:
            builtin.search(fetcher, {"keywords": ["react"]})
        self.assertIn("robots.txt", str(caught.exception))
        self.assertEqual(page_calls(fetcher.calls), [])


class JobBankTests(unittest.TestCase):
    def test_parse_listing(self):
        jobs = jobbank.parse_listing(fixture("jobbank_search.html"), jobbank.BASE)
        self.assertEqual(len(jobs), 2)
        first, second = jobs
        self.assertEqual(first["url"], "https://www.jobbank.gc.ca/jobsearch/jobposting/501")
        self.assertEqual(first["title"], "software developer")
        self.assertEqual(first["company"], "Maple Code Inc.")
        self.assertEqual(first["location"], "Toronto (ON)")
        self.assertEqual(first["salary"], "CAD 45.00 to CAD 55.00 hourly")
        self.assertIs(first["remote"], False)
        self.assertTrue(first["postedAt"].startswith("2026-12-23"))
        self.assertIs(second["remote"], True)

    def test_job_page_rdfa(self):
        job = {"description": None, "location": None}
        jobbank.read_job_page(job, fixture("jobbank_job.html"), "https://www.jobbank.gc.ca/jobsearch/jobposting/501")
        self.assertIn("Write, modify, integrate and test software code", job["description"])
        self.assertIn("37.5 hours per week", job["description"])
        self.assertIn("Toronto", job["location"])

    def test_listing_urls(self):
        urls = jobbank.listing_urls({"keywords": ["Frontend Developer"], "location": "Toronto"})
        self.assertEqual(urls, ["https://www.jobbank.gc.ca/jobsearch/jobsearch"
                                "?searchstring=Frontend+Developer&locationstring=Toronto&sort=D"])
        remote = jobbank.listing_urls({"keywords": ["Frontend Developer"], "location": "", "remoteOnly": True})
        self.assertEqual(remote, ["https://www.jobbank.gc.ca/jobsearch/jobsearch"
                                  "?searchstring=Frontend+Developer&fskl=15141&sort=D"])


class JobbermanTests(unittest.TestCase):
    def test_verified_employers_badges_and_cards_without_a_company(self):
        card = """<article data-cy="listing-cards-components"><h3><a data-cy="listing-title-link"
          href="/listings/%s">UI/UX Designer</a></h3><p>%s</p><span class="inline-flex">Skill assessment</span>
          <span class="inline-flex">Remote (Work From Home)</span></article>"""
        page = card % ("a1", '<a class="truncate text-text-link" href="/company/x">Med Bill, L.L.C</a>') + card % ("b2", "")
        jobs = network.parse_listing("brightermonday")(page, "https://www.brightermonday.co.ke/jobs/remote")
        self.assertEqual([(j["company"], j["location"], j["remote"]) for j in jobs],
                         [("Med Bill, L.L.C", "Remote (Work From Home)", True)])

    def test_parse_listing(self):
        jobs = network.parse_listing("jobberman")(fixture("jobberman_listing.html"),
                                                  "https://www.jobberman.com/jobs/software-data")
        self.assertEqual(len(jobs), 2)
        first, second = jobs
        self.assertEqual(first["externalId"], "software-developer-k72kdx")
        self.assertEqual(first["company"], "Lagos Apps Ltd")
        self.assertEqual(first["location"], "Lagos")
        self.assertEqual(first["salary"], "NGN 70,000 - 150,000")
        self.assertIsNotNone(first["postedAt"])
        self.assertIn("detail-oriented", first["description"])
        self.assertEqual(second["url"], "https://www.jobberman.com/listings/data-analyst-ab12cd")
        self.assertIsNone(second["salary"])  # "Confidential"
        self.assertEqual(second["location"], "Abuja")

    def test_country_picks_the_national_site(self):
        self.assertEqual(network.listing_urls("jobberman", {"keywords": ["developer"], "country": "gh"})[0],
                         "https://www.jobberman.com.gh/jobs/software-data")
        self.assertEqual(network.listing_urls("brightermonday", {"keywords": [], "country": "ug"})[0],
                         "https://www.brightermonday.co.ug/jobs")
        self.assertEqual(network.listing_urls("brightermonday", {"keywords": ["developer"]})[0],
                         "https://www.brightermonday.co.ke/jobs/software-data")

    def test_remote_only_reads_the_remote_listings(self):
        self.assertEqual(network.listing_urls("jobberman", {"keywords": ["developer"], "remoteOnly": True}),
                         ["https://www.jobberman.com/jobs/software-data/remote",
                          "https://www.jobberman.com/jobs/software-data/remote?page=2"])
        fetcher = StubFetcher({
            "https://www.jobberman.com/robots.txt": ROBOTS_OPEN,
            "https://www.jobberman.com/jobs/software-data/remote": fixture("jobberman_listing.html"),
        })
        jobs = SOURCES["jobberman"].search(fetcher, {"keywords": ["software developer"], "remoteOnly": True})
        self.assertEqual([j["remote"] for j in jobs], [True])  # its card names a city, not "remote"

    def test_search_fills_from_job_page(self):
        fetcher = StubFetcher({
            "https://www.jobberman.com/robots.txt": ROBOTS_OPEN,
            "https://www.jobberman.com/jobs/software-data": fixture("jobberman_listing.html"),
            "https://www.jobberman.com/listings/software-developer-k72kdx": fixture("jobberman_job.html"),
        })
        jobs = SOURCES["jobberman"].search(fetcher, {"keywords": ["software developer"], "country": "ng"})
        self.assertEqual(len(jobs), 1)
        self.assertIn("clients across Nigeria", jobs[0]["description"])

    def test_rate_limit_is_raised(self):
        fetcher = StubFetcher({
            "https://www.brightermonday.co.ke/robots.txt": ROBOTS_OPEN,
            "https://www.brightermonday.co.ke/*": RateLimited("HTTP 429 from www.brightermonday.co.ke", 429),
        })
        with self.assertRaises(RateLimited):
            SOURCES["brightermonday"].search(fetcher, {"keywords": ["developer"]})


class ReadPagesFallbackTests(unittest.TestCase):
    def test_priority_order_and_page_cap(self):
        site = "https://example.org"
        fetcher = StubFetcher({site + "/robots.txt": HttpError("HTTP 404", 404), site + "/*": "<html></html>"})
        seen = []

        def on_page(url, html):
            seen.append(url)
            return [(site + "/low", 0), (site + "/high", 5), (site + "/low", 0)] if url.endswith("/start") else []

        result = crawler.read_pages(fetcher, [site + "/start"], on_page, max_pages=2)
        self.assertEqual(seen, [site + "/start", site + "/high"])
        self.assertEqual((result.requested, result.pages_ok), (2, 2))


if __name__ == "__main__":
    unittest.main()
