import json
import unittest

from tests.helpers import StubFetcher
from tests.test_guess import FakeSMTP, make
from jobbuddy_scraper import emails, github, guess, pattern, search
from jobbuddy_scraper.http import HttpError, RateLimited

COMMITS = "https://api.github.com/search/commits?q=committer-email%3Aacme.dev&per_page=30"
AUTHORS = "https://api.github.com/search/commits?q=author-email%3Aacme.dev&per_page=30"
MEMBERS = "https://api.github.com/orgs/acme/members?per_page=30"


def commit(email, name):
    return {"commit": {"author": {"email": email, "name": name}, "committer": {"email": "noreply@github.com", "name": "GitHub"}}}


class GithubTests(unittest.TestCase):
    def test_commit_pairs_are_pattern_evidence_not_contacts(self):
        f = StubFetcher({COMMITS: json.dumps({"items": [
            commit("jane.doe@acme.dev", "Jane Doe"), commit("bob.ray@acme.dev", "Bob Ray"),
            commit("x@other.com", "X Y"), commit("noreply@acme.dev", "Bot Bot")]})})
        out = github.mine(f, "Acme", "acme.dev")
        self.assertEqual(out["named"], [("jane.doe@acme.dev", "Jane Doe"), ("bob.ray@acme.dev", "Bob Ray")])
        self.assertEqual(out["contacts"], [])

    def test_hr_looking_member_is_a_candidate(self):
        f = StubFetcher({
            MEMBERS: json.dumps([{"login": "tal"}, {"login": "dev1"}]),
            "https://api.github.com/users/tal": json.dumps({"name": "Tara Lin", "bio": "Talent acquisition @ Acme",
                                                           "email": "tara.lin@acme.dev", "company": "Acme"}),
            "https://api.github.com/users/dev1": json.dumps({"name": "Dev One", "bio": "I write Rust", "email": None}),
        })
        out = github.mine(f, "Acme", "acme.dev")
        self.assertEqual(out["people"], [{"name": "Tara Lin", "role": "Talent acquisition @ Acme"}])
        self.assertEqual(out["contacts"][0]["email"], "tara.lin@acme.dev")
        self.assertIn(("tara.lin@acme.dev", "Tara Lin"), out["named"])

    def test_token_header_and_rate_limit_stops_source(self):
        seen = []

        class F(StubFetcher):
            def get(self, url, headers=None):
                seen.append((url, headers))
                raise HttpError("HTTP 403", 403, "api.github.com")
        out = github.mine(F(), "Acme", "acme.dev", token="tok")
        self.assertEqual(out["named"], [])
        self.assertEqual(len(seen), 1)  # stopped after the first refusal
        self.assertEqual(seen[0][1]["Authorization"], "Bearer tok")

    def test_time_box(self):
        ticks = iter([0, 0, 100, 100, 100])
        f = StubFetcher({COMMITS: json.dumps({"items": []})})
        github.mine(f, "Acme", "acme.dev", clock=lambda: next(ticks))
        self.assertEqual(len(f.calls), 1)

    def test_scrape_learns_format_and_checks_hr_person(self):
        f = StubFetcher({
            "https://acme.dev/": "<p>hello</p>",
            COMMITS: json.dumps({"items": [commit("jane.doe@acme.dev", "Jane Doe"), commit("bob.ray@acme.dev", "Bob Ray")]}),
            MEMBERS: json.dumps([{"login": "tal"}]),
            "https://api.github.com/users/tal": json.dumps({"name": "Tara Lin", "bio": "Recruiter", "email": None}),
        })
        verifier = make(accept=lambda l: l == "tara.lin")
        res = emails.scrape(f, "Acme", "acme.dev", [], 3, verifier=verifier, web_search=True, searxng_url="http://s.invalid")
        self.assertEqual(res["pattern"]["template"], "{first}.{last}")
        self.assertEqual(res["pattern"]["observed"], 2)
        hit = [e for e in res["emails"] if e["email"] == "tara.lin@acme.dev"]
        self.assertTrue(hit and hit[0]["verified"] and hit[0]["name"] == "Tara Lin")
        self.assertFalse([e for e in res["emails"] if e["email"] == "jane.doe@acme.dev"])


class DomainLookupTests(unittest.TestCase):
    CB = "https://autocomplete.clearbit.com/v1/companies/suggest?query=Acme+Labs"

    def test_autocomplete_close_match(self):
        f = StubFetcher({self.CB: json.dumps([{"name": "Acme Labs Inc", "domain": "acmelabs.io"}])})
        self.assertEqual(search.lookup_autocomplete(f, "Acme Labs"), "https://acmelabs.io")

    def test_autocomplete_rejects_other_company(self):
        f = StubFetcher({self.CB: json.dumps([{"name": "Zeta Corp", "domain": "zeta.com"}])})
        self.assertIsNone(search.lookup_autocomplete(f, "Acme Labs"))

    def test_probe_accepts_title_match_and_skips_parked(self):
        f = StubFetcher({
            "https://acmelabs.com/": "<title>Domain for sale</title> acmelabs parked",
            "https://acmelabs.io/": "<html><title>Acme Labs | Home</title></html>",
        })
        self.assertEqual(search.probe_domains(f, "Acme Labs"), "https://acmelabs.io")
        self.assertEqual(f.calls, ["https://acmelabs.com/", "https://acmelabs.io/"])

    def test_probe_rejects_unrelated_title(self):
        f = StubFetcher({"https://acmelabs.com/": "<title>Cheap hosting</title>"})
        self.assertIsNone(search.probe_domains(f, "Acme Labs"))

    def test_find_website_prefers_autocomplete_before_search(self):
        f = StubFetcher({self.CB: json.dumps([{"name": "Acme Labs", "domain": "acmelabs.io"}])})
        self.assertEqual(search.find_website(f, None, "Acme Labs"), ("https://acmelabs.io", []))


class DomainSessionCapTests(unittest.TestCase):
    def test_per_domain_cap(self):
        v = make(accept=lambda l: False, max_domains_per_hour=30, max_sessions_per_domain=3)
        statuses = [v.verify("acme.dev", ["l%d" % i])["status"] for i in range(5)]
        self.assertEqual(statuses, ["ok", "ok", "ok", "rate-limited", "rate-limited"])
        self.assertEqual(len(FakeSMTP.instances), 3)


if __name__ == "__main__":
    unittest.main()
