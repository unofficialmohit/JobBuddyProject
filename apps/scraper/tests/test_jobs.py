import unittest
from datetime import datetime, timezone

from tests.helpers import StubFetcher, fixture
from jobbuddy_scraper import normalize
from jobbuddy_scraper.http import Blocked, HttpError, RateLimited
from jobbuddy_scraper.jobs import careers, linkedin, naukri, wellfound

NOW = datetime(2026, 12, 19, 12, 0, tzinfo=timezone.utc)
KEYS = {"externalId", "title", "company", "companyDomain", "location", "remote",
        "url", "description", "postedAt", "salary"}


class NormalizeTests(unittest.TestCase):
    def test_relative_dates(self):
        self.assertEqual(normalize.parse_date("2 days ago", NOW), "2026-12-17T00:00:00Z")
        self.assertEqual(normalize.parse_date("Posted 1 week ago", NOW), "2026-12-12T00:00:00Z")
        self.assertEqual(normalize.parse_date("30+ days ago", NOW), "2026-11-19T00:00:00Z")
        self.assertEqual(normalize.parse_date("Just now", NOW), "2026-12-19T00:00:00Z")
        self.assertEqual(normalize.parse_date("Yesterday", NOW), "2026-12-18T00:00:00Z")

    def test_absolute_dates(self):
        self.assertEqual(normalize.parse_date("2026-12-10"), "2026-12-10T00:00:00Z")
        self.assertEqual(normalize.parse_date("2026-12-12T09:30:00Z"), "2026-12-12T09:30:00Z")
        self.assertEqual(normalize.parse_date("Dec 5, 2026"), "2026-12-05T00:00:00Z")
        self.assertIsNone(normalize.parse_date("whenever"))
        self.assertIsNone(normalize.parse_date(None))

    def test_text_helpers(self):
        self.assertEqual(normalize.clean_text("  a \n\xa0 b  "), "a b")
        self.assertIsNone(normalize.clean_text("   "))
        self.assertEqual(normalize.html_to_text("<p>One</p><ul><li>Two</li><li>Three</li></ul>"),
                         "One\nTwo\nThree")
        self.assertEqual(normalize.bare_domain("https://www.Acme.dev/x"), "acme.dev")


class LinkedInTests(unittest.TestCase):
    def test_parse(self):
        jobs = linkedin.parse_search(fixture("linkedin_search.html"), NOW)
        self.assertEqual(len(jobs), 2)
        first = jobs[0]
        self.assertEqual(set(first), KEYS)
        self.assertEqual(first["externalId"], "3912345678")
        self.assertEqual(first["title"], "React Native Developer")
        self.assertEqual(first["company"], "Acme Technologies")
        self.assertEqual(first["location"], "Bangalore, Karnataka, India")
        self.assertEqual(first["url"], "https://www.linkedin.com/jobs/view/3912345678")
        self.assertEqual(first["postedAt"], "2026-12-17T00:00:00Z")
        self.assertIs(first["remote"], False)
        second = jobs[1]
        self.assertTrue(second["remote"])
        self.assertEqual(second["salary"], "₹20L/yr - ₹30L/yr")
        self.assertEqual(second["postedAt"], "2026-12-12T00:00:00Z")

    def test_search_stops_on_empty_page_and_limit(self):
        fetcher = StubFetcher({"https://www.linkedin.com/jobs-guest/*": fixture("linkedin_search.html")})
        jobs = linkedin.search(fetcher, {"keywords": ["react native"], "location": "Bangalore",
                                         "remote": True, "limit": 1})
        self.assertEqual(len(jobs), 1)
        self.assertEqual(len(fetcher.calls), 1)
        self.assertIn("keywords=react%20native", fetcher.calls[0])
        self.assertIn("f_WT=2", fetcher.calls[0])

    def test_first_page_error_raises_later_page_error_keeps_jobs(self):
        with self.assertRaises(RateLimited):
            linkedin.search(StubFetcher(default=RateLimited("HTTP 429 from linkedin.com", 429)),
                            {"keywords": [], "limit": 10})

        class Flaky(StubFetcher):
            def get(self, url, headers=None):
                if "start=0" in url:
                    return fixture("linkedin_search.html")
                raise RateLimited("HTTP 429", 429)

        jobs = linkedin.search(Flaky(), {"keywords": ["x"], "limit": 50})
        self.assertEqual(len(jobs), 2)


class NaukriTests(unittest.TestCase):
    def test_parse(self):
        jobs = naukri.parse_search(fixture("naukri_search.html"), NOW)
        self.assertEqual(len(jobs), 2)
        a, b = jobs
        self.assertEqual(a["externalId"], "271220001234")
        self.assertEqual(a["company"], "Acme Technologies")
        self.assertEqual(a["location"], "Bengaluru, Remote")
        self.assertTrue(a["remote"])
        self.assertEqual(a["salary"], "12-18 Lacs PA")
        self.assertEqual(a["postedAt"], "2026-12-16T00:00:00Z")
        self.assertTrue(a["url"].startswith("https://www.naukri.com/job-listings-react-native"))
        self.assertNotIn("?", a["url"])
        self.assertIn("React Native and TypeScript", a["description"])
        self.assertEqual(b["url"], "https://www.naukri.com/job-listings-mobile-engineer-initech-pune-271220009999")
        self.assertIsNone(b["salary"])
        self.assertEqual(b["postedAt"], "2026-12-19T00:00:00Z")

    def test_url_building(self):
        self.assertEqual(naukri.build_url(["React Native", "TypeScript"], "Bangalore", False, 1),
                         "https://www.naukri.com/react-native-typescript-jobs-in-bangalore")
        self.assertEqual(naukri.build_url(["react"], "", True, 2),
                         "https://www.naukri.com/react-jobs-2?wfhType=2")


class NaukriApiTests(unittest.TestCase):
    API = "https://www.naukri.com/jobapi/v3/search*"

    def test_parse_api(self):
        import json
        jobs = naukri.parse_api(json.loads(fixture("naukri_api.json")), NOW)
        self.assertEqual(len(jobs), 2)
        a, b = jobs
        self.assertEqual(a["externalId"], "271220001234")
        self.assertEqual(a["company"], "Acme Technologies")
        self.assertEqual(a["location"], "Bengaluru")
        self.assertEqual(a["salary"], "12-18 Lacs PA")
        self.assertEqual(a["postedAt"], "2025-12-19T00:00:00Z")
        self.assertEqual(a["url"], "https://www.naukri.com/job-listings-react-native-developer-acme-bengaluru-2-to-5-years-271220001234")
        self.assertIn("React Native and TypeScript", a["description"])
        self.assertIsNone(b["salary"])
        self.assertEqual(b["postedAt"], "2026-12-17T00:00:00Z")

    def test_search_uses_api(self):
        fetcher = StubFetcher({self.API: fixture("naukri_api.json")})
        jobs = naukri.search(fetcher, {"keywords": ["react native"], "location": "Bangalore", "remote": False, "limit": 5})
        self.assertEqual(len(jobs), 2)
        self.assertIn("keyword=react%20native", fetcher.calls[0])
        self.assertIn("location=Bangalore", fetcher.calls[0])

    def test_api_captcha_falls_back_to_html_cards(self):
        fetcher = StubFetcher({self.API: Blocked("HTTP 406", 406, "naukri.com"),
                               "https://www.naukri.com/react-jobs-in-pune": fixture("naukri_search.html")})
        jobs = naukri.search(fetcher, {"keywords": ["react"], "location": "Pune", "remote": False, "limit": 5})
        self.assertEqual(len(jobs), 2)

    def test_api_and_shell_page_report_blocked(self):
        fetcher = StubFetcher({self.API: Blocked("HTTP 406", 406, "naukri.com"),
                               "https://www.naukri.com/*": fixture("naukri_shell.html")})
        with self.assertRaises(Blocked) as ctx:
            naukri.search(fetcher, {"keywords": ["react"], "location": "Pune", "remote": False, "limit": 5})
        self.assertIn("Naukri's bot protection", str(ctx.exception))

    def test_empty_results_page_is_not_blocked(self):
        fetcher = StubFetcher({self.API: Blocked("HTTP 406", 406, "naukri.com"),
                               "https://www.naukri.com/*": "<html><title>x</title><body>No jobs found</body></html>"})
        self.assertEqual(naukri.search(fetcher, {"keywords": ["zzz"], "location": "", "remote": False, "limit": 5}), [])


class WellfoundTests(unittest.TestCase):
    def test_wellfound_details_fill_description_from_the_job_page(self):
        page = ('<script type="application/ld+json">{"@type": "JobPosting", "title": "Full Stack Engineer",'
                ' "description": "<p>Build the <b>whole</b> app.</p>",'
                ' "hiringOrganization": {"@type": "Organization", "name": "Gains.com", "sameAs": "https://gains.com"},'
                ' "datePosted": "2026-12-11T17:31:02Z"}</script>')

        class Fake:
            calls = []

            def get(self, url, headers=None):
                self.calls.append(url)
                if url.endswith("/2-b"):
                    raise wellfound.Blocked("blocked")
                return page

        jobs = [
            {"url": "https://wellfound.com/jobs/1-a", "description": None, "company": None, "companyDomain": None,
             "salary": "$100k", "postedAt": None, "location": None},
            {"url": "https://wellfound.com/jobs/2-b", "description": None, "company": None},
            {"url": "https://wellfound.com/jobs/3-c", "description": None, "company": None},
        ]
        fake = Fake()
        wellfound.add_details(fake, jobs)
        self.assertEqual(jobs[0]["description"], "Build the whole app.")
        self.assertEqual(jobs[0]["company"], "Gains.com")
        self.assertEqual(jobs[0]["companyDomain"], "gains.com")
        self.assertEqual(jobs[0]["salary"], "$100k")  # the listing's own value is kept
        self.assertIsNone(jobs[2]["description"])  # stopped at the refusal
        self.assertEqual(len(fake.calls), 2)

    def test_next_data(self):
        jobs = wellfound.parse_listing(fixture("wellfound_next.html"), NOW)
        self.assertEqual([j["externalId"] for j in jobs], ["9001", "9002"])
        first = jobs[0]
        self.assertEqual(first["company"], "Hooli")
        self.assertEqual(first["url"], "https://wellfound.com/jobs/9001-founding-react-native-engineer")
        self.assertTrue(first["remote"])
        self.assertEqual(first["location"], "Bangalore, Remote")
        self.assertEqual(first["postedAt"], "2025-12-18T00:00:00Z")
        self.assertEqual(first["salary"], "₹20L – ₹30L")
        self.assertIs(jobs[1]["remote"], False)

    def test_link_fallback(self):
        jobs = wellfound.parse_listing(fixture("wellfound_links.html"))
        self.assertEqual([j["externalId"] for j in jobs], ["3344556", "3344557"])
        self.assertEqual(jobs[0]["title"], "Product Designer")
        self.assertEqual(jobs[0]["company"], "Globex")
        self.assertEqual(jobs[1]["company"], "Initech")
        self.assertEqual(jobs[0]["url"], "https://wellfound.com/jobs/3344556-product-designer")

    def test_url_building(self):
        self.assertEqual(wellfound.build_url("mobile-engineer", "Bangalore", False),
                         "https://wellfound.com/role/l/mobile-engineer/bangalore")
        self.assertEqual(wellfound.build_url("frontend-engineer", "x", True),
                         "https://wellfound.com/role/r/frontend-engineer")
        self.assertEqual(wellfound.build_url("software-engineer", None, False),
                         "https://wellfound.com/role/software-engineer")

    def test_roles_are_known_slugs(self):
        self.assertEqual(wellfound.roles_for(["React Native Developer", "TypeScript"]),
                         ["mobile-engineer", "frontend-engineer"])
        self.assertEqual(wellfound.roles_for(["Chef"]), ["software-engineer"])
        self.assertEqual(wellfound.roles_for([]), ["software-engineer"])

    def test_company_comes_from_the_startup(self):
        jobs = wellfound.parse_listing(fixture("wellfound_role.html"), NOW)
        self.assertEqual([(j["title"], j["company"]) for j in jobs],
                         [("Senior Software Engineer", "Fuze"), ("React Native Developer", "Pied Piper")])

    def test_search_ranks_matching_titles_first(self):
        fetcher = StubFetcher({"https://wellfound.com/role/l/mobile-engineer/bangalore": fixture("wellfound_role.html")})
        jobs = wellfound.search(fetcher, {"keywords": ["react native"], "location": "Bangalore",
                                          "remote": False, "limit": 10})
        self.assertEqual(jobs[0]["title"], "React Native Developer")
        self.assertEqual(len(jobs), 2)

    def test_challenge_page_is_blocked_not_empty(self):
        with self.assertRaises(Blocked) as ctx:
            wellfound.parse_listing(fixture("wellfound_challenge.html"))
        self.assertIn("bot protection", str(ctx.exception))

    def test_403_is_reported_as_blocked(self):
        fetcher = StubFetcher(default=Blocked("HTTP 403 from wellfound.com (blocked by bot protection)", 403))
        with self.assertRaises(Blocked):
            wellfound.search(fetcher, {"keywords": ["react"], "location": None, "remote": False, "limit": 5})

    def test_unknown_city_falls_back_to_the_role_page(self):
        fetcher = StubFetcher({"https://wellfound.com/role/mobile-engineer": fixture("wellfound_role.html"),
                               "https://wellfound.com/role/l/mobile-engineer/*": "<html></html>"})
        jobs = wellfound.search(fetcher, {"keywords": ["android"], "location": "Nowhere", "remote": False, "limit": 5})
        self.assertEqual(len(jobs), 2)


class CareersTests(unittest.TestCase):
    def test_jsonld(self):
        jobs = careers.parse_page(fixture("careers_jsonld.html"), "https://acme.dev/careers")
        self.assertEqual(len(jobs), 2)
        be = jobs[0]
        self.assertEqual(be["externalId"], "BE-42")
        self.assertEqual(be["company"], "Acme Inc")
        self.assertEqual(be["companyDomain"], "acme.dev")
        self.assertEqual(be["location"], "Bangalore, KA, IN")
        self.assertEqual(be["description"], "Build APIs.\nNode\nPostgres")
        self.assertEqual(be["postedAt"], "2026-12-10T00:00:00Z")
        self.assertIn("3000000", be["salary"])
        self.assertTrue(jobs[1]["remote"])
        self.assertEqual(jobs[1]["postedAt"], "2026-12-12T09:30:00Z")

    def test_keyword_filter(self):
        jobs = careers.parse_page(fixture("careers_jsonld.html"), "https://acme.dev/careers", ["designer"])
        self.assertEqual([j["title"] for j in jobs], ["Remote Designer"])

    def test_ats_links(self):
        jobs = careers.parse_page(fixture("careers_ats.html"), "https://globex.com/careers")
        by_url = {j["url"]: j["title"] for j in jobs}
        self.assertEqual(by_url["https://boards.greenhouse.io/globex/jobs/4455667"], "Senior Data Engineer")
        self.assertEqual(by_url["https://jobs.lever.co/globex"], "Open roles (Lever)")
        self.assertEqual(by_url["https://job-boards.greenhouse.io/embed/job_board?for=globex"],
                         "Open roles (Greenhouse)")
        self.assertEqual(by_url["https://globex.wd5.myworkdayjobs.com/en-US/External"], "Open roles (Workday)")
        self.assertEqual(by_url["https://jobs.ashbyhq.com/globex/0f9c1d2e-aaaa-bbbb-cccc-1234567890ab"],
                         "Platform Engineer")
        self.assertEqual(len(jobs), 5)

    def test_heuristic_links(self):
        jobs = careers.parse_page(fixture("careers_links.html"), "https://initech.com/careers")
        titles = [j["title"] for j in jobs]
        self.assertEqual(titles, ["Senior Frontend Developer", "QA Engineer, Pune", "Office Manager"])
        self.assertEqual(jobs[0]["company"], "Initech")
        self.assertEqual(jobs[0]["url"], "https://initech.com/careers/senior-frontend-developer")

    def test_postings_linked_as_cards_and_on_another_site(self):
        page = """<a href="/">Home</a><a href="https://other.com/jobs/123">Someone else's engineer</a>
          <a href="/profile/job_details/1690022942358388"><h3>Software Engineer, Systems</h3>
            <span>Tel Aviv, Israel</span><span>London, UK</span><p>Software Engineering and a longer line of text</p></a>
          <a href="https://acme.keka.com/careers/jobdetails/145024"><h4>Finance Head</h4><p>Pune</p></a>
          <a href="/jobDetail?id=5aa01b8a"><b>Category Manager</b><p>Mumbai</p><p>Apply now</p></a>
          <a href="/job-openings/?page=2">Next</a>"""
        jobs = careers.parse_page(page, "https://acme.dev/careers")
        self.assertEqual([(j["title"], j["url"]) for j in jobs], [
            ("Software Engineer, Systems", "https://acme.dev/profile/job_details/1690022942358388"),
            ("Finance Head", "https://acme.keka.com/careers/jobdetails/145024"),
            ("Category Manager", "https://acme.dev/jobDetail?id=5aa01b8a")])

    def test_a_whole_card_linked_to_a_numbered_job_takes_its_first_line(self):
        card = "<div>%s</div>" + "<div>Function</div><div>Business Process Services</div><div>Location</div>" * 3
        page = '<a href="/candidate/jobs/438597J">%s</a><a href="/careers/life-at-acme">%s</a>' % (
            card % "Procure To Pay Team Member", card % "Life at Acme")
        jobs = careers.parse_page(page, "https://acme.dev/candidate/jobs/search")
        self.assertEqual([j["title"] for j in jobs], ["Procure To Pay Team Member"])

    def test_postings_behind_a_button_take_the_title_of_their_card(self):
        tile = """<ui-job-tile><div><span class="job-title">%s</span><span>Bengaluru</span></div>
          <a href="/ms/candidatev2/main/careers/jobDetails/%s">View and Apply</a></ui-job-tile>"""
        page = "<h1>Open Jobs</h1>" + tile % ("CLM Intern", "a6895ce1") + tile % ("Tax Manager", "a689ad2e")
        jobs = careers.parse_page(page, "https://acme.darwinbox.in/ms/candidatev2/main/careers/allJobs")
        self.assertEqual([j["title"] for j in jobs], ["CLM Intern", "Tax Manager"])
        self.assertTrue(jobs[0]["url"].endswith("/careers/jobDetails/a6895ce1"))
        # no title of its own in reach: the page's heading or another card's title is not taken
        bare = "<h1>Open Jobs</h1>" + "".join('<p><a href="/jobdetails/%d">Apply now</a></p>' % n for n in (1, 2))
        self.assertEqual(careers.parse_page(bare, "https://acme.dev/careers"), [])

    def test_a_chat_widget_is_not_a_job_board(self):
        page = """<iframe src="https://eu.winstonchat.smartrecruiters.com/v2?options=1"></iframe>
          <a href="/en/jobs/7440001/technology-consultant/">Technology Consultant</a>"""
        jobs = careers.parse_page(page, "https://jobs.acme.com/en/jobs/")
        self.assertEqual([j["title"] for j in jobs], ["Technology Consultant"])
        self.assertEqual(careers.ats_name("https://jobs.smartrecruiters.com/acme"), "smartrecruiters")

    def test_postings_linked_without_text_take_their_label(self):
        page = """<a class="tile" aria-labelledby="4165" href="/en/sites/CX_1/job/4165"></a>
          <div id="4165"><span>Senior SRE</span><span>Krakow, Poland</span></div>
          <a aria-label="Data Analyst" href="/en/sites/CX_1/job/4166"><svg></svg></a><a href="/en/sites/CX_1/job/4167"></a>"""
        jobs = careers.parse_page(page, "https://jobs.acme.com/en/sites/CX_1/jobs")
        self.assertEqual([j["title"] for j in jobs], ["Senior SRE", "Data Analyst"])

    def test_button_texts(self):
        for text in ("View and Apply", "Apply", "Apply now", "Learn more", "View details", "See job details", "Read more →"):
            self.assertTrue(careers.BUTTON_TEXT.match(text), text)
        for text in ("Apply Scientist", "Viewer Growth Lead", "Learning Designer", "Moreover Analyst"):
            self.assertFalse(careers.BUTTON_TEXT.match(text), text)

    def test_search_over_pages(self):
        fetcher = StubFetcher({"https://acme.dev/careers": fixture("careers_jsonld.html"),
                               "https://initech.com/careers": fixture("careers_links.html")})
        jobs = careers.search(fetcher, {"careerPages": ["https://acme.dev/careers", "https://dead.io/x",
                                                        "https://initech.com/careers"],
                                        "keywords": [], "limit": 3})
        self.assertEqual(len(jobs), 3)

    def test_follows_one_jobs_link(self):
        fetcher = StubFetcher({"https://hooli.com/careers": fixture("careers_landing.html"),
                               "https://hooli.com/jobs": fixture("careers_jsonld.html")})
        jobs = careers.search(fetcher, {"careerPages": ["https://hooli.com/careers"], "keywords": [], "limit": 10})
        self.assertEqual(len(jobs), 2)
        self.assertEqual(fetcher.calls, ["https://hooli.com/careers", "https://hooli.com/jobs"])

    def test_time_budget_and_page_cap(self):
        pages = ["https://c%d.example.com/careers" % i for i in range(40)]
        fetcher = StubFetcher(default=fixture("careers_jsonld.html"))
        careers.search(fetcher, {"careerPages": pages, "keywords": [], "limit": 5})
        self.assertEqual(len(fetcher.calls), careers.MAX_PAGES)
        late = StubFetcher(default=fixture("careers_jsonld.html"))
        with self.assertRaises(HttpError):
            careers.search(late, {"careerPages": pages[:3], "keywords": [], "limit": 5}, budget=-1)
        self.assertEqual(late.calls, [])

    def test_rate_limit_stops_the_source(self):
        fetcher = StubFetcher(default=RateLimited("HTTP 429", 429, "x"))
        with self.assertRaises(RateLimited):
            careers.search(fetcher, {"careerPages": ["https://a.io/careers"], "limit": 5})

    def test_all_pages_failing_raises(self):
        with self.assertRaises(HttpError):
            careers.search(StubFetcher(), {"careerPages": ["https://dead.io/x"], "limit": 5})


if __name__ == "__main__":
    unittest.main()
