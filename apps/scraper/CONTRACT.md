# Scraper worker contract

The Python worker is an add-on to the TypeScript backend. The TypeScript server stays the only backend the apps talk to: it calls this worker over HTTP on the same machine, merges what comes back with its own results, and works normally (without these sources) when the worker is not running.

## Process

- Listens on `127.0.0.1`, port from `SCRAPER_PORT` (default `4100`).
- If `SCRAPER_TOKEN` is set, every request except `GET /v1/health` must send `X-Scraper-Token: <token>`; otherwise 401.
- JSON in, JSON out, UTF-8. Errors: `{ "error": { "code": "BAD_REQUEST" | "UNAUTHORIZED" | "INTERNAL", "message": "…" } }` with a 4xx/5xx status.
- Python 3.10+. It must run embedded on Android and iOS, so everything except Scrapy is the standard library plus pure-Python packages (`beautifulsoup4` with the built-in `html.parser`, `dnspython`), and no browsers.
- Scrapy is optional: it reads career pages, Built In, Job Bank, Jobberman, BrighterMonday and every page of an email search. Where it does not run (not installed, the iPhone simulator, or `JOBBUDDY_SCRAPY=0`) the built-in urllib fetcher does the same work. `/v1/health` reports it as `scrapy` (true, false, or null while it starts).
- Polite by default: one request at a time per host, at least 1.5 s between requests to the same host, a normal browser User-Agent, 15 s timeout per request, honours HTTP 429 by stopping that source for the run.

## Endpoints

### `GET /v1/health`
`200 { "ok": true, "version": "1.0.0", "sources": ["linkedin", "naukri", "wellfound", "careers", "builtin", "jobbank", "jobberman", "brightermonday"], "emailSources": ["website", "websearch", "maps", "commoncrawl", "github", "hackernews", "npm", "packagist", "googleplay", "europepmc", "guess"], "startedAt": "2026-12-19T10:00:00Z", "python": "3.14.2", "scrapy": true, "scrapyVersion": "2.17.0" }`
- `sources`: the job sources. `emailSources`: where an email search looks (`guess` = common addresses checked with the mail server).
- `startedAt`: when this worker process started (UTC). `python`: the interpreter version.

### `GET /v1/logs?after=<seq>`
Token required. Everything the worker logged since it started (its own logging, the `http.server` request log, handler exceptions and anything written to stderr), newest last. The last 2000 lines are kept; secrets (the token, env values whose name ends in `KEY`/`SECRET`/`TOKEN`/`PASSWORD`, `password=…`, bearer tokens, passwords inside connection strings) are replaced with `[redacted]` before a line is stored. Calls to `/v1/health` and `/v1/logs` are not logged.
`200 { "lines": [{ "seq": 41, "at": "2026-12-19T10:00:03.120Z", "level": "info", "message": "…" }], "nextAfter": 41, "reset": false }`
- `after` (default `0`): only lines with `seq > after`. Send the previous `nextAfter` to follow the log live.
- `level`: `info` | `warn` | `error`.
- `reset: true` means `after` was past the newest line, so the worker restarted since the last call: all lines are returned and the caller should replace what it holds.
- `400` when `after` is not an integer.

### `DELETE /v1/logs`
Token required. Forgets every line kept so far. The numbering goes on, so a cursor from before stays valid.
`200 { "nextAfter": 41 }`

### `POST /v1/jobs/search`
Request:
```json
{
  "sources": ["linkedin", "naukri", "wellfound", "careers"],
  "keywords": ["react native", "typescript"],
  "location": "Bangalore",
  "remote": false,
  "limit": 50,
  "careerPages": ["https://example.com/careers"],
  "ignoreRobots": false,
  "country": "ng",
  "remoteOnly": []
}
```
- `sources`: subset to run; unknown names are ignored. `careers` only runs when `careerPages` is non-empty. The sources run side by side.
- `country`: optional ISO 3166 alpha-2 code of the user's country. Jobberman reads its Ghana site for `gh` (else Nigeria), BrighterMonday its Uganda or Tanzania site for `ug`/`tz` (else Kenya).
- `remoteOnly`: optional subset of `sources` to read only remote jobs from; `location` is ignored for them. The API lists the regional sources (`builtin` US, `jobbank` Canada, `jobberman` Nigeria and Ghana, `brightermonday` Kenya, Uganda and Tanzania) here when the user lives elsewhere and wants remote work, and leaves them out of `sources` when the user lives elsewhere and does not. They read the site's own remote listing.
- `limit`: max jobs per source (1–100).
- `ignoreRobots`: `true` reads the `careerPages` even where robots.txt asks not to (default `false`). The API sends it only for the sites in `READ_ANYWAY` (packages/core career-pages-data.ts). It changes nothing for the other sources.
- `careers`: at most 25 pages are read (4 in parallel, one request at a time per host) within a 45 s budget. A request with a single page gets 20 s in all and 10 s per fetch: the API's background website check sends one page per request, one after the other. When nothing could be read (robots.txt refuses, or no HTML came back) `error` says so. Per page: JSON-LD `JobPosting`, else links to a known ATS, else links that look like job titles matching `keywords`; when the page has none, one obvious "all jobs / openings" link is followed.
- Regional sites (`builtin`, `jobbank`, `jobberman`, `brightermonday`): the listing pages robots.txt allows are read (Built In and the Jobberman sites by job family, e.g. `/jobs/dev-engineering`, `/jobs/software-data`, since their search URLs are disallowed; Job Bank by its search), the jobs whose title and summary contain every distinctive word of a keyword are kept (role words such as developer/engineer are loose), and up to 15 of their job pages are opened for the full text, salary and date (JSON-LD, or Job Bank's RDFa). 40 s budget per source.
- Blocked vs empty: a site that refuses non-browser clients (HTTP 403/406, a challenge or captcha page, an empty script-rendered shell) gives `error: "blocked by <Site>'s bot protection (…)"`; `error: null` with `jobs: []` really means no results. Naukri's search API demands a reCAPTCHA token, so it is reported blocked unless it serves job cards; Wellfound works through its role pages (`/role/l/<role>/<city>`).

Response `200`:
```json
{
  "results": [
    {
      "source": "linkedin",
      "jobs": [
        {
          "externalId": "3912345678",
          "title": "React Native Developer",
          "company": "Acme",
          "companyDomain": "acme.dev",
          "location": "Bangalore, Karnataka",
          "remote": false,
          "url": "https://www.linkedin.com/jobs/view/3912345678",
          "description": "Plain text, may be null",
          "postedAt": "2026-12-18T00:00:00Z",
          "salary": "₹12L – ₹18L"
        }
      ],
      "error": null,
      "durationMs": 2310
    }
  ]
}
```
- One entry per source that ran, in request order. A failing source has `jobs: []` and `error` set (short, human readable, e.g. `"HTTP 429 from linkedin.com"`); other sources still return.
- `externalId` is stable per source (used to dedupe). `companyDomain`, `location`, `remote`, `description`, `postedAt`, `salary` may be null.

### `POST /v1/jobs/parse`
Reads a career page the caller already has (the phone app's own browser opened it). No request is made.
Request: `{ "url": "https://acme.dev/careers", "html": "<html>…", "keywords": ["react"] }`
`200 { "jobs": [job, …], "next": "https://acme.dev/careers/openings" }`: jobs as in `/v1/jobs/search`; `next` is the page's "open positions" link when it lists none itself, else `null`.

### `POST /v1/emails/scrape`
Request:
```json
{ "company": "Acme", "domain": "acme.dev", "pages": ["https://acme.dev/careers"], "maxPages": 15, "names": ["Jane Doe"], "searxngUrl": "http://127.0.0.1:8080", "githubToken": "…" }
```
- Crawls the company site, same domain (and subdomains) only, up to `maxPages` (default 15, max 40; robots.txt and sitemap requests do not count). robots.txt is honoured. Order: the home page and `pages`, then links and sitemap URLs whose path looks like contact/about/careers/team/jobs/imprint/privacy (shallower paths first), then fixed paths (`/contact`, `/careers`, `/about`, `/team`, `/company`, `/press`, `/imprint`, `/impressum`, `/.well-known/security.txt`, ...). Up to 200 URLs are read from `sitemap.xml` (or the sitemaps robots.txt names). A long slug (over four words) is an article, not a contact page, even when it contains such a word. URLs are deduped (fragment, trailing slash, `www.` and http/https ignored); a page linked as a better one moves up. One request per host every 1.5 s, 15 s timeout, stop on HTTP 429.
- `domain` is optional when `company` is given: the worker then looks up the official website: a name-suggestion service (`autocomplete.clearbit.com`, no key; a suggestion whose name closely matches), then `{name}.com/.io/.co/.in/.co.in` probed in turn (accepted only when the live page's title carries the company name and it is not a parked / for-sale page; time-boxed to 10 s), then web search, then OpenStreetMap Nominatim at most one request per second and returns it as `website`; no website found gives `emails: []` and `error: "company website not found"`. Callers do this only when they do not already know the site.
- `searxngUrl` (optional): a SearXNG instance for web search; the worker's `SEARXNG_URL` env var is the fallback, and with neither it uses DuckDuckGo's HTML endpoint. A backend is dropped for the rest of the request on HTTP 429 or a captcha page.
- Web search: up to 6 queries per company (`"domain" email`, `"domain" hr OR careers OR recruitment email`, `site:domain email OR contact`, `"company" careers email`, then per known name `"name" "domain" email` and the guessed `first.last@`/`flast@`/`first@` addresses), 2 result pages each. Addresses on the company domain found in titles and snippets are returned as `method: "search"`, `confidence: "medium"`, `verified: false`, `foundOn` the result URL; the SMTP check below runs on them first, and a confirmed one becomes `verified: true`, `high`. Free-mail, email-finder and social domains are ignored.
- `githubToken` (optional): token for GitHub lookups; the worker's `GITHUB_TOKEN` env var is the fallback; sent as `Authorization: Bearer`. Without one the low anonymous limit applies.
- GitHub (with web search on; time-boxed to ~15 s, any 403/429 ends it for the request): `search/commits` for `committer-email:{domain}` and `author-email:{domain}` (30 each) yields `(email, name)` pairs on the domain (noreply excluded). They are named observations for pattern learning (strong evidence) and are not returned as contacts unless the name looks HR-related. `orgs/{label}/members` (label = the domain's first label, or the slugified company name) then up to 10 `users/{login}` profiles: a public email on the domain is more pattern evidence; a bio/company mentioning recruiting, talent, HR, people ops or hiring makes the person a named candidate (added to `names`, so their address is built from the learned pattern and SMTP-checked; their public email, if any, is returned as `method: "search"`). `orgs/{label}`: an address on the domain on the organisation's own page is returned as `method: "search"`. Evidence counts in `pattern.observed`.
- `names` (optional, at most 20 strings): known people at the company, used to guess name-based addresses (`first.last`, `flast`, ...) and to search for them.
- Other public sources (with web search on; 15 s each; a 403/429 or any error ends only that source), returned as `method: "search"` with `foundOn`: `hackernews` (the company's posts of the last three years in "Who is hiring?" threads, rated like an address on a careers page), `googleplay` (the contact address on the company's app pages, found through its Play developer page or Apple's app search, because Play's own search page is closed to programs), `npm` and `packagist` (package maintainers and authors) and `europepmc` (authors of papers). People in the last three are not contacts: they only count as evidence for the address format, and only shared inboxes (`info@`, `jobs@` ...) are returned. OpenStreetMap listings are read for every company.
- Every source outside the site runs at the same time as the site crawl; no order between them.
- Common Crawl: the latest collection's index is queried for archived HTML pages of the domain (status 200), the top ~10 (contact/about/careers-like first) are read by byte range from the archive and mined the same way. The company site is not contacted for these. Time-boxed to 20 s; any error ends the source. Addresses only seen there are `method: "commoncrawl"`.
- Names: for an address on a page, a "Firstname Lastname" (capitalised pair, particles like van/von/de allowed) within ~160 characters before or ~80 after is attached as `name`, only if the local part is one of the formats rendered from that name. Shared inboxes (hr@, info@ ...) never get a name.
- Pattern learning: the 14 templates (`{first}.{last}`, `{f}{last}`, `{first}`, `{first}{last}`, `{f}.{last}`, `{first}_{last}`, `{first}{l}`, `{last}`, `{last}.{first}`, `{first}.{l}`, `{f}{l}`, `{last}{f}`, `{first}-{last}`, `{last}{first}`) start from prior weights and are updated by the named addresses seen for the domain (strong evidence, credit split when a local fits several templates) and by the shape of unnamed personal addresses (weak evidence). The ranking orders the name guesses; the best template is returned as `pattern`.
- After the crawl the worker guesses hiring addresses (`hr`, `careers`, `jobs`, `recruitment`, `recruiting`, `talent`, `hiring`, `people`, `hello`, `info`, `contact`, `sales`, `support`, `admin`, `team`, `office`, plus name patterns, at most 30) and checks each with an SMTP `RCPT TO` probe against the domain's MX (port 25, nothing is sent). Name guesses follow the learned template order, and once one address of a person is confirmed that person's remaining guesses are skipped. Addresses already seen on the site or the web are checked first. Details: port 25 is tested once (cached 15 min) and SMTP is skipped when blocked; at most 2 MX hosts are tried; STARTTLS is used when offered (failures ignored); a 4xx reply is "unknown" and not retried, 5xx is invalid; a random local part detects catch-all. Only guessed addresses the server accepts are returned, as `smtp-verified`. Unverified guesses are never returned. A catch-all domain (accepts a random address) returns no guesses. Results are cached per domain; at most 30 domains are probed per hour, and at most 3 SMTP sessions are opened to any one domain per hour (in memory; beyond that `verification.status` is `rate-limited`).

Response `200`:
```json
{
  "emails": [
    { "email": "info@acme.dev", "name": null, "role": null, "confidence": "medium", "foundOn": "https://acme.dev/contact",
      "method": "scraped", "verified": false, "mx": "ok", "score": 48, "flags": [] },
    { "email": "careers@acme.dev", "name": null, "role": null, "confidence": "high", "foundOn": null,
      "method": "smtp-verified", "verified": true, "mx": "ok", "score": 61, "flags": ["role"] }
  ],
  "pagesVisited": 7,
  "error": null,
  "verification": { "status": "ok", "catchAll": false, "checked": 12 },
  "website": null,
  "pattern": { "template": "{first}.{last}", "probability": 0.74, "observed": 3 }
}
```
- Emails are lowercased, deduped, on the company's domain (or a subdomain), with obvious junk removed (images, `example.com`, `noreply`, sentry/wix placeholders). Decodes `mailto:`, Cloudflare `data-cfemail`, and `name [at] domain [dot] com` / `name at domain dot com` obfuscation.
- `confidence`: `high` for hiring/HR/recruiting/careers/talent/jobs addresses or one found on a careers page next to hiring words; `medium` for a person's address or a general inbox (info, hello, contact); `low` otherwise.
- `name`/`role` filled when the page shows them next to the address (for a verified name-pattern guess, `name` is the person it was built from).
- `mx`: DNS check of every returned address's domain with `dnspython` (works even when port 25 is blocked, cached per domain): `ok` = MX record, or none but an A/AAAA record (implicit MX); `unknown` = DNS timed out or failed (the address is kept); `none` = no MX and no address record, the domain does not exist, or a null MX: such addresses are dropped, so `none` is not normally seen in a response.
- `score` (0-100) and `flags`: `score` = 20 + rule rating of the address (hiring inbox +25, person/general +12) + 8 per source (max 3) + 8 name attached + 8 matches the learned pattern + 8 `mx` ok + 25 SMTP-verified, minus 10 on a catch-all domain (unless verified), 25 gibberish, 40 disposable. `confidence` is the band of the score: `high` 50+, `medium` 35-49, `low` below; the TS side maps the score the same way. `flags` may hold `role` (shared inbox), `free-mail`, `disposable`, `gibberish` (small built-in lists, no downloads).
- `pattern` (null only when the request failed before the crawl): the domain's most likely address template, its probability (from priors, then evidence) and `observed`, the number of addresses used as evidence (0 = priors only).
- `website`: the site found for the company when the request had no `domain`, else `null`.
- `method`: `scraped` (found on a page, `verified` false), `commoncrawl` (found in an archived copy of the site), `search` (published outside the site: web search, a map listing, GitHub or one of the other public sources), `smtp-verified` (guessed, the mail server accepted it, `verified` true, `confidence` `high`, `foundOn` null).
- `verification` (null when nothing was guessed): `status` is `ok`, `catch-all`, `no-mx`, `unreachable` (port 25 blocked or refused, common on home and mobile networks), `rate-limited` (hourly domain cap) or `error`; `checked` is how many guesses got an answer. None of these fail the request.
