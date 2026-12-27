import json
import unittest

from tests.helpers import StubFetcher

from jobbuddy_scraper import emails, github, public_sources
from jobbuddy_scraper.http import HttpError

HN = "https://hn.algolia.com/api/v1/search_by_date*"
NPM = "https://registry.npmjs.org/-/v1/search?text=acme&size=100"
PLAY = "https://play.google.com/store/apps/"


def find(source, responses, company="Acme", clock=None):
    fetcher = StubFetcher({k: v if isinstance(v, (str, Exception)) else json.dumps(v) for k, v in responses.items()})
    args = (clock,) if clock else ()
    found = public_sources.find(source, fetcher, company, "acme.dev", emails._addresses_in, *args)
    return [(f["email"], f["name"], f["contact"]) for f in found], fetcher.calls


class PublicSourcesTest(unittest.TestCase):
    def test_hacker_news_reads_hiring_threads_only(self):
        hits = [
            {"objectID": "1", "story_title": "Ask HN: Who is hiring? (May 2026)",
             "comment_text": "Acme | Remote<p>Write to jobs [at] acme [dot] dev or <a href=\"x\">dana@acme.dev</a>, not x@other.com"},
            {"objectID": "2", "story_title": "Ask HN: Who wants to be hired? (May 2026)", "comment_text": "me@acme.dev"},
            {"objectID": "3", "story_title": None, "comment_text": None},
        ]
        found, calls = find("hackernews", {HN: {"hits": hits}})
        self.assertEqual(found, [("jobs@acme.dev", None, True), ("dana@acme.dev", None, True)])
        self.assertEqual(len(calls), 2)  # by domain, then by name; the same post counts once

    def test_npm_maintainers_are_evidence_not_contacts(self):
        maintainers = [{"username": "a", "email": "ana.diaz@acme.dev"}, {"email": "npm@acme.dev"}, {"email": "b@gmail.com"},
                       {"username": "no-mail"}]
        found, _ = find("npm", {NPM: {"objects": [{"package": {"name": "@acme/ui", "maintainers": maintainers}}, {"package": None}]}})
        self.assertEqual(found, [("ana.diaz@acme.dev", None, False)])

    def test_packagist_reads_two_packages_of_the_vendor(self):
        package = {"package": {"versions": {"1.0": {"authors": [{"name": "Ana Diaz", "email": "ana@acme.dev"}]},
                                            "0.9": {"authors": None}}}}
        found, calls = find("packagist", {
            "https://packagist.org/packages/list.json?vendor=acme": {"packageNames": ["acme/a", "acme/b", "acme/c"]},
            "https://packagist.org/packages/acme/a.json": package, "https://packagist.org/packages/acme/b.json": package})
        self.assertEqual(found, [("ana@acme.dev", "Ana Diaz", False)])
        self.assertEqual(len(calls), 3)

    def test_google_play_uses_the_developer_page_first(self):
        found, calls = find("googleplay", {
            PLAY + "developer?id=Acme&hl=en": '<a href="/store/apps/details?id=dev.acme.app">x</a>',
            PLAY + "details?id=dev.acme.app&hl=en": '<a href="mailto:support@acme.dev">m</a><a href="mailto:x@other.com">y</a>'})
        self.assertEqual(found, [("support@acme.dev", None, True)])
        self.assertFalse(any("/store/search" in c or "itunes" in c for c in calls))  # Play's search is off limits

    def test_google_play_falls_back_to_the_companys_own_apple_apps(self):
        apps = [{"bundleId": "com.other.app", "sellerUrl": "https://other.com"},
                {"bundleId": "io.apps.one", "sellerUrl": "https://www.acme.dev/app"}, {"bundleId": "dev.acme.two"},
                {"bundleId": "dev.acme.three"}, {"bundleId": "dev.acme.bad-id"}]
        found, calls = find("googleplay", {
            "https://itunes.apple.com/search?term=Acme&entity=software&limit=10": {"results": apps},
            PLAY + "details?id=dev.acme.two&hl=en": "mailto:hello@acme.dev"})
        self.assertEqual(found, [("hello@acme.dev", None, True)])
        self.assertEqual([c.split("id=")[1] for c in calls if "details" in c], ["io.apps.one&hl=en", "dev.acme.two&hl=en"])

    def test_paper_authors_come_with_their_names(self):
        author = {"firstName": "Ana Maria", "lastName": "Diaz", "authorAffiliationDetailsList": {
            "authorAffiliation": [{"affiliation": "Acme, Oslo. Electronic address: ana.diaz@acme.dev."}]}}
        found, _ = find("europepmc", {"https://www.ebi.ac.uk/europepmc/*": {
            "resultList": {"result": [{"source": "MED", "id": "1", "authorList": {"author": [author, {}]}}, {}]}}})
        self.assertEqual(found, [("ana.diaz@acme.dev", "Ana Diaz", False)])

    def test_a_refusal_an_odd_answer_and_the_clock_end_a_source_quietly(self):
        for source in public_sources.SOURCES:
            with self.subTest(source):
                for status in (403, 429):
                    found, calls = find(source, {"https://*": HttpError("HTTP %d" % status, status, "x")})
                    self.assertEqual((found, len(calls)), ([], 1))
                for answer in ("<html>", "[]", "null", '{"hits": 1, "objects": [1], "packageNames": [2], "results": {}, "resultList": []}'):
                    self.assertEqual(find(source, {"https://*": answer})[0], [])
                ticks = iter([0.0] + [99.0] * 9)
                self.assertEqual(find(source, {}, clock=lambda: next(ticks)), ([], []))

    def test_scrape_offers_contacts_and_learns_the_format_from_the_others(self):
        class NoGuess:
            def verify(self, domain, locals_, groups):
                return {"status": "unreachable", "catchAll": False, "verified": [], "checked": 0}

            def mx(self, domain):
                return "ok"

        hn = {"hits": [{"objectID": "1", "story_title": "Ask HN: Who is hiring?", "comment_text": "Mail dana@acme.dev"}]}
        npm = {"objects": [{"package": {"name": "acme", "maintainers": [
            {"email": "%s@acme.dev" % who} for who in ("ana.diaz", "bo.lind", "cy.ray", "hello")]}}]}
        fetcher = StubFetcher({"https://acme.dev/": "<p>Acme</p>", HN: json.dumps(hn), NPM: json.dumps(npm),
                               "https://api.github.com/orgs/acme": json.dumps({"email": "Info@acme.dev"})})
        out = emails.scrape(fetcher, "Acme", "acme.dev", [], 2, verifier=NoGuess())
        self.assertEqual({e["email"]: (e["method"], e["foundOn"]) for e in out["emails"]}, {
            "dana@acme.dev": ("search", "https://news.ycombinator.com/item?id=1"),
            "hello@acme.dev": ("search", "https://www.npmjs.com/package/acme"),
            "info@acme.dev": ("search", None)})
        self.assertEqual(out["pattern"]["template"], "{first}.{last}")
        self.assertGreaterEqual(out["pattern"]["observed"], 3)


class GithubInboxTest(unittest.TestCase):
    def test_only_an_address_on_the_domain_counts(self):
        def inbox(email):
            fetcher = StubFetcher({"https://api.github.com/orgs/acme": json.dumps({"email": email})})
            return [c["email"] for c in github.mine(fetcher, "Acme", "acme.dev")["contacts"]]
        self.assertEqual(inbox("hello@acme.dev"), ["hello@acme.dev"])
        self.assertEqual(inbox("me@gmail.com"), [])
        self.assertEqual(inbox(None), [])


if __name__ == "__main__":
    unittest.main()
