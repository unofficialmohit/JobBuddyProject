import unittest

from tests.helpers import StubFetcher, fixture, page_calls
from jobbuddy_scraper import crawler, emails
from jobbuddy_scraper.http import HttpError, RateLimited


def by_email(items):
    return {e["email"]: e for e in items}


class ExtractTests(unittest.TestCase):
    def test_home_filters_junk(self):
        found = by_email(emails.extract_emails(fixture("email_home.html"), "https://acme.dev/", "acme.dev"))
        self.assertEqual(list(found), ["info@acme.dev"])
        self.assertEqual(found["info@acme.dev"]["confidence"], "medium")

    def test_contact_cfemail_and_obfuscation(self):
        found = by_email(emails.extract_emails(fixture("email_contact.html"),
                                               "https://acme.dev/contact", "acme.dev"))
        self.assertEqual(set(found), {"help@acme.dev", "john@acme.dev", "hello@acme.dev"})
        self.assertEqual(found["help@acme.dev"]["confidence"], "low")   # role inbox
        self.assertEqual(found["john@acme.dev"]["confidence"], "medium")  # person
        self.assertEqual(found["hello@acme.dev"]["confidence"], "medium")  # general inbox

    def test_careers_page(self):
        found = by_email(emails.extract_emails(fixture("email_careers.html"),
                                               "https://acme.dev/careers", "acme.dev"))
        self.assertEqual(found["jobs@acme.dev"]["confidence"], "high")
        self.assertEqual(found["team@acme.dev"]["confidence"], "high")   # general, but hiring words nearby
        self.assertEqual(found["priya.nair@acme.dev"]["confidence"], "medium")
        self.assertEqual(found["ops_team_77@acme.dev"]["confidence"], "low")
        self.assertIn("sales@careers.acme.dev", found)  # subdomain allowed
        self.assertNotIn("x@acme.dev.png", found)
        rahul = found["rahul@acme.dev"]
        self.assertEqual((rahul["name"], rahul["role"]), ("Rahul Verma", "Head of Talent"))
        self.assertTrue(all(e["foundOn"] == "https://acme.dev/careers" for e in found.values()))

    def test_decode_cfemail(self):
        key = 0x4a
        enc = "%02x" % key + "".join("%02x" % (ord(c) ^ key) for c in "a@b.co")
        self.assertEqual(emails.decode_cfemail(enc), "a@b.co")
        self.assertIsNone(emails.decode_cfemail("zz"))

    def test_other_domain_rejected(self):
        self.assertTrue(emails.is_junk("someone@gmail.com", "acme.dev"))
        self.assertTrue(emails.is_junk("a@example.com", None))
        self.assertTrue(emails.is_junk("noreply@acme.dev", "acme.dev"))
        self.assertFalse(emails.is_junk("hr@acme.dev", "acme.dev"))


def _no_guess(*args, **kwargs):
    from jobbuddy_scraper import guess
    return guess.Verifier(resolver=lambda d: ("unknown", []))


class CrawlTests(unittest.TestCase):
    def run_crawl(self, pages, max_pages=15):
        fetcher = StubFetcher(pages)
        result = emails.scrape(fetcher, None, "acme.dev", [], max_pages, verifier=_no_guess(), web_search=False)
        return fetcher, result

    def test_normalize_url(self):
        n = emails.normalize_url
        self.assertEqual(n("https://Acme.dev/about/#team"), "https://acme.dev/about")
        self.assertEqual(n("https://acme.dev"), "https://acme.dev/")
        self.assertIsNone(n("mailto:a@b.co"))

    def test_follows_same_domain_links_only_and_dedupes(self):
        home = ('<a href="/team/">Team</a><a href="/team#x">Team again</a><a href="https://other.com/contact">x</a>'
                '<a href="https://careers.acme.dev/open">Open roles</a><a href="/logo.png">img</a>')
        fetcher, result = self.run_crawl({
            "https://acme.dev/": home,
            "https://acme.dev/team": "<p>Write to ann [at] acme [dot] dev or bob at acme dot dev</p>",
            "https://careers.acme.dev/open": '<a href="mailto:Jobs@acme.dev?subject=Hi">apply</a>',
        })
        self.assertEqual(len(fetcher.calls), len(set(fetcher.calls)))  # no URL twice
        self.assertTrue(all("other.com" not in u and not u.endswith(".png") for u in fetcher.calls))
        self.assertIn("https://careers.acme.dev/open", fetcher.calls)
        self.assertEqual({e["email"] for e in result["emails"]}, {"ann@acme.dev", "bob@acme.dev", "jobs@acme.dev"})

    def test_priority_and_page_cap(self):
        links = "".join('<a href="/blog/p%d">post</a>' % i for i in range(30))
        home = links + '<a href="/reach-out">Contact us</a>'
        fetcher, _ = self.run_crawl({"https://acme.dev/": home, "https://acme.dev/reach-out": "<p>x</p>"}, 6)
        calls = page_calls(fetcher.calls)
        self.assertEqual(len(calls), 6)
        self.assertEqual(calls[0], "https://acme.dev/")
        self.assertEqual(calls[1], "https://acme.dev/reach-out")  # useful link before blog posts and guessed paths

    def test_image_false_positives_dropped(self):
        _, result = self.run_crawl({"https://acme.dev/": "<p>logo@2x.png icon@acme.dev.svg real@acme.dev</p>"})
        self.assertEqual([e["email"] for e in result["emails"]], ["real@acme.dev"])

    def test_stops_on_429(self):
        fetcher = StubFetcher({"https://acme.dev/": "<a href='/contact'>c</a>",
                               "https://acme.dev/robots.txt": HttpError("HTTP 404", 404)},
                              default=RateLimited("HTTP 429", 429))
        result = emails.scrape(fetcher, None, "acme.dev", [], 15, verifier=_no_guess(), web_search=False)
        self.assertEqual(len(page_calls(fetcher.calls)), 2)
        self.assertEqual(result["pagesVisited"], 1)


class ScrapeTests(unittest.TestCase):
    def pages(self):
        return {
            "https://acme.dev/": fixture("email_home.html"),
            "https://acme.dev/contact": fixture("email_contact.html"),
            "https://acme.dev/careers": fixture("email_careers.html"),
        }

    def test_crawl_merges_and_sorts(self):
        fetcher = StubFetcher(self.pages())
        result = emails.scrape(fetcher, "Acme", "https://www.acme.dev", ["https://elsewhere.com/x"], 12,
                               verifier=_no_guess(), web_search=False)
        self.assertIsNone(result["error"])
        self.assertEqual(result["pagesVisited"], 3)  # home, contact, careers; 404s are not counted
        order = [e["confidence"] for e in result["emails"]]
        self.assertEqual(order, sorted(order, key=lambda c: -{"high": 3, "medium": 2, "low": 1}[c]))
        self.assertEqual(result["emails"][0]["confidence"], "high")
        self.assertNotIn("https://elsewhere.com/x", fetcher.calls)

    def test_max_pages(self):
        fetcher = StubFetcher(self.pages(), default="<p></p>")
        result = emails.scrape(fetcher, None, "acme.dev", [], 2, verifier=_no_guess(), web_search=False)
        self.assertEqual(len(page_calls(fetcher.calls)), 2)
        self.assertEqual(result["pagesVisited"], 2)

    def test_total_failure_reports_error(self):
        result = emails.scrape(StubFetcher(default=RateLimited("HTTP 429 from acme.dev", 429)),
                               None, "acme.dev", [], 5, verifier=_no_guess(), web_search=False)
        self.assertEqual(result["emails"], [])
        self.assertEqual(result["pagesVisited"], 0)
        self.assertIn("429", result["error"])


class PageOrderTest(unittest.TestCase):
    def test_www_and_http_are_the_same_page(self):
        key = crawler.page_key
        self.assertEqual(key("http://www.acme.dev/jobs/?x=1#top"), key("https://acme.dev/jobs/?x=1"))
        self.assertEqual(key("https://acme.dev"), key("https://www.acme.dev/"))
        self.assertNotEqual(key("https://jobs.acme.dev/"), key("https://acme.dev/"))

    def test_an_article_that_mentions_a_job_word_is_not_a_contact_page(self):
        for path in ("/contact-us", "/en/our-team", "/work-with-us", "/privacy"):
            self.assertTrue(emails._useful_url("https://acme.dev" + path), path)
        for path in ("/blog/a-career-in-remote-working", "/blog/how-we-built-our-team-in-2026", "/pricing"):
            self.assertFalse(emails._useful_url("https://acme.dev" + path), path)

    def test_a_linked_page_moves_ahead_of_its_place_as_a_guess(self):
        # /contact-us is one of the fixed guesses (read last), but here the home page links to it
        fetcher = StubFetcher({"https://acme.dev/": "<a href='https://www.acme.dev/contact-us'>Contact</a>"
                                                    "<a href='/people/list'>People</a>"}, default="<p></p>")
        emails.crawl(fetcher, "acme.dev", [], 4)
        self.assertEqual(page_calls(fetcher.calls)[:3], [
            "https://acme.dev/", "https://www.acme.dev/contact-us", "https://acme.dev/people/list"])


if __name__ == "__main__":
    unittest.main()
