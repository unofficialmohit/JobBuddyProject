# JobBuddy scraper worker

An **optional add-on** to the TypeScript backend. It scrapes sources that have no API: public job
listings (LinkedIn guest search, Naukri, Wellfound, company career pages) and contact emails from
company websites. The TypeScript server calls it over HTTP on the same machine and merges the
results with its own; everything keeps working when the worker is not running.

The HTTP API is defined in [CONTRACT.md](CONTRACT.md). Pure Python 3.10+, standard library plus
`beautifulsoup4` (no C extensions, no browsers), so it can also run embedded in the mobile apps.

## Run

```bash
cd apps/scraper
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
SCRAPER_PORT=4100 SCRAPER_TOKEN=change-me python3 -m jobbuddy_scraper
```

- `SCRAPER_PORT` (default `4100`), always bound to `127.0.0.1`.
- `SEARXNG_URL` (optional): SearXNG instance for web email search and company website lookup; the API can also send it per request. Unset: DuckDuckGo's HTML search.
- `GITHUB_TOKEN` (optional): sent as `Authorization: Bearer` to api.github.com for commit-email and org-member lookups; the API can also send it per request as `githubToken`. Works without it at GitHub's low anonymous limit.
- `SCRAPER_TOKEN`: when set, every request except `GET /v1/health` needs `X-Scraper-Token`.

Embedding (mobile): `from jobbuddy_scraper.server import start; thread = start(port, token)` starts
the server on a daemon thread; `thread.server.shutdown()` stops it. Port `0` picks a free port.

## Test

```bash
cd apps/scraper && python3 -m unittest discover -s tests
```

Tests are offline: HTML fixtures in `tests/fixtures/` and a stubbed fetcher; no network is used.

## Layout

- `jobbuddy_scraper/server.py`: routes, token check, JSON errors, `main()` and `start()`.
- `jobbuddy_scraper/http.py`: polite fetcher (1.5 s per-host spacing, one request at a time per host,
  browser User-Agent, 15 s timeout, HTTP 429 stops that source for the run).
- `jobbuddy_scraper/jobs/{linkedin,naukri,wellfound,careers}.py`: one module per source. The
  `SELECTORS` block at the top of each file is the only place that knows the site's markup; update it
  when a site changes.
- `jobbuddy_scraper/emails.py`: site crawl and email extraction rules; `jobbuddy_scraper/guess.py`: address guessing and SMTP checks (needs `dnspython`); `jobbuddy_scraper/search.py`: web search email discovery and company website lookup; `jobbuddy_scraper/pattern.py`: name formats and company pattern learning; `jobbuddy_scraper/quality.py`: flags and scoring; `jobbuddy_scraper/commoncrawl.py`: archived pages (also tunable at the top).
- `jobbuddy_scraper/normalize.py`: shared job shape, text cleanup, date parsing ("2 days ago").

Notes: for career pages, `keywords` filter the jobs found (ATS board links are always kept).

## Responsible use

Scraping should respect each site's terms of service, robots rules and rate limits. Keep request
volumes small and personal; do not lower the per-host spacing. Sites change markup and may block
automated access (403/429); that is reported as a per-source error, not hidden.
