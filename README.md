# JobBuddy

JobBuddy is a personal job-search assistant. It collects job listings, ranks them against your skills and preferences, finds the hiring contact at each company, and sends personalized cold emails from your own mailbox at a safe pace, tracking replies.

It runs as a **web app**, an **Android app**, an **iPhone app**, and an **API**. The mobile apps can run the whole backend **inside the phone**, so they work with no server at all.

> **Status:** API, web app and mobile app (with its own built-in server) are complete.

## Download

<!-- downloads:start -->
| Platform | Architecture | Works on | Download |
|---|---|---|---|
| Android | Universal (arm64-v8a + x86_64) | Every supported Android phone (larger file) | [JobBuddy-v1.0.10.apk](https://github.com/unofficialmohit/JobBuddyProject/releases/download/v1.0.10/JobBuddy-v1.0.10.apk) |
| Android | arm64-v8a | Most Android phones from 2017 on | [JobBuddy-v1.0.10-arm64-v8a.apk](https://github.com/unofficialmohit/JobBuddyProject/releases/download/v1.0.10/JobBuddy-v1.0.10-arm64-v8a.apk) |
| Android | x86_64 | Emulators and Chromebooks | [JobBuddy-v1.0.10-x86_64.apk](https://github.com/unofficialmohit/JobBuddyProject/releases/download/v1.0.10/JobBuddy-v1.0.10-x86_64.apk) |
| iPhone | arm64 (unsigned) | iPhone with iOS 15.1 or newer, installed by sideloading | [JobBuddy-v1.0.10-unsigned.ipa](https://github.com/unofficialmohit/JobBuddyProject/releases/download/v1.0.10/JobBuddy-v1.0.10-unsigned.ipa) |
<!-- downloads:end -->

Older versions are on the [releases page](https://github.com/unofficialmohit/JobBuddyProject/releases).

Every download is the app with its own built-in server: it works with the laptop off.

- **Android:** open the APK on the phone and allow installing from your browser. The universal APK works on every supported phone; the `arm64-v8a` one is smaller and fits most phones from 2017 on. 32-bit phones are not supported.
- **iPhone:** the IPA is unsigned. Install it with a sideloading tool (for example Sideloadly or AltStore), which signs it with your Apple ID. With a free Apple ID the app must be re-signed every 7 days.

## Features

### Accounts and security
- Email + password accounts with short-lived access tokens and rotating refresh tokens; log in to the same account on the web and on any phone that shares the database
- Change password from Settings
- Every secret (App Password, AI key, provider keys) is encrypted at rest with AES-256-GCM and never sent back to the app; keys are shown masked
- In-app API keys: each user enters their own provider keys in Settings, or pastes them all at once as JSON (Import keys)

### Profile and resumes
- Profile: designations, skills, cities, work mode (remote / hybrid / office), salary range, experience, signature links (phone, LinkedIn, GitHub, portfolio)
- Upload a resume PDF (2 MB at most) and fill the profile from it, with an AI provider or with built-in patterns when there is none
- Several resumes: name them, pick a default, and choose which one each campaign attaches
- A resume per job: pick one of yours or upload one for that job alone; it goes with every email about the job
- Optimize Resume: after checking a resume against a posting, the AI rewrites it for that job as a new PDF, lists what it changed and flags what your original resume does not say. When your AI cannot do it (or you have none), you get a prompt to paste into another AI, and upload the PDF it makes

### Finding jobs
- Company job boards (Greenhouse, Lever, Ashby, Workday, Workable, Pinpoint, Recruitee, SmartRecruiters, Teamtailor): about 80 built-in boards, a catalog of about 1,000 more checked boards from large companies and startups worldwide, and about 800 company career pages
- Background check of every company website (about 1,900): after a refresh, each site is read one at a time while you keep using the app; it carries on where it stopped after a restart, and each site ends as read or failed with the reason
- Finds more startup boards on its own: recent Hacker News posts that link a Lever, Greenhouse or Ashby board add that company to the search
- Remote boards and feeds: Remotive, RemoteOK, Jobicy, Himalayas, Arbeitnow, We Work Remotely, Hacker News "Who is hiring"
- Regional job sites, used when your country matches (elsewhere, only their remote jobs, if you picked Remote): Get on Board (Latin America), MyCareersFuture (Singapore), and with the Python worker Built In (US), Job Bank (Canada), Jobberman (Nigeria, Ghana) and BrighterMonday (Kenya, Uganda, Tanzania)
- Key-based APIs: Adzuna, Jooble, FindWork (enter keys in Settings → API keys)
- With the optional Python worker: LinkedIn, Wellfound (with each job's full text from its posting page) and company career pages; on the phone, Naukri and the career pages that open only in a real browser are read through a hidden in-app browser
- Turn each source on or off; a source that needs a missing key stays off and says so
- Polite fetching: timeouts, limited retries, and a source that rate-limits is skipped for the rest of that refresh; one failing source never fails the refresh
- Duplicates stored once: company names ignore Inc/Ltd/Pvt/GmbH/LLC and punctuation, titles ignore case, a remote copy matches the same role in a city, and a second listing fills in missing salary, text and date
- Refresh every 6 hours and on demand (with a spinner in the header); a refresh also starts the website check when the last full one is more than 6 hours old (24 hours for the automatic refresh); add a careers page, or paste a job link or job text
- A job that came without its text reads its posting page when you open it (or tap Read the posting)
- A salary in another currency than yours is not filtered by your salary range, and the job says so
- Posted date and time on every job; search with a 2-second debounce; filters by bucket, status and work mode; sort by match or recency

### Matching
- An explainable 0–100 score per job (skills, title, experience, location and remote eligibility, salary, freshness) with a reason for every point
- Sorted into Qualified, Review and Rejected; shortlist, dismiss and undo
- Hide jobs you already emailed (Settings → Profile): only that job leaves the list, other and new jobs of the company still show
- Block a company from one of its jobs: its jobs leave your lists until you unblock it (Settings → Blocked companies)
- Optional AI fit score (1–5 with a reason: apply / consider / skip)

### Finding who to email
- A discovery waterfall that stops at the first confident contact: emails in the job post, the company website (robots.txt respected), the Python finder, Hunter, Tomba, Snov, Apollo, GetProspect, Skrap, LeadMagic, Prospeo, AI lookup (only addresses the AI quotes verbatim from the web), then guessed inboxes marked unverified
- The Python finder crawls the company site, learns the address pattern from public sources, checks MX records with DNS, verifies over SMTP where allowed and scores each address
- Company inboxes (hr@, careers@, sales@ …) are checked and shown on the job only when they are valid
- The Python finder looks in the company site, web search, map listings, archived pages, GitHub, Hacker News hiring posts, npm, Packagist, Google Play app pages and research papers, all at the same time; addresses of package maintainers and paper authors only teach it the company's address format and are not offered as contacts
- Turn each email finder on or off in Settings → Email finders; paid lookups are not repeated for the same company within 30 days
- Add contacts by hand or import a CSV
- Email one person from a job in two steps: pick who, then write it from a template, with an optional AI rephrase

### Writing and sending emails
- Templates for first emails and follow-ups with variables (`{{firstName}}`, `{{company}}`, `{{role}}`, `{{opener}}`, `{{mySkills}}` …); a line whose variable is empty is dropped
- Campaigns: draft emails for one job or many, review and edit each draft (or rewrite the opener with AI), then approve
- Drafts skip suppressed addresses, people already emailed and companies contacted within the cooldown (30 days by default)
- Sending from your own mailbox (SMTP with an App Password): daily limit with a warm-up (5 a day, then +3 a day), a random gap between emails, a sending window in your timezone, retries with backoff, and up to 3 follow-ups in the same thread
- Reply tracking over IMAP: a reply stops the follow-ups, bounces and "please don't email me" replies add the address to the do-not-email list, auto-replies are ignored
- Every email ends with an opt-out line
- Today screen: drafts waiting for review, queued emails, today's sends and replies, new qualified jobs and per-campaign results
- Outbox: one row per job with its company, status and when the next email goes out
- Every email sent and received about a job on one page, each one unfolds; answer a reply from there, in the same thread and with a resume attached if you like

### Mobile app (Android and iPhone)
- Website check button on the Jobs screen: a spinner while it runs and a tick when every site was checked; tap it for the progress, the time of the last full check and the status of each site
- Runs the whole backend inside the phone (embedded Node.js), talking to your Supabase database, so it works with the laptop off
- Keeps sending in the background (Android) with a foreground service and a live notification ("3 of 8 emails sent today · 4 waiting to send · 1 reply today"); shows only while emails are waiting to send, comes back a moment after it is swiped away, and has a Close button; asks to be excluded from battery optimisation
- Runs the Python worker on the phone too (job scraping and email finding), on Android and iPhone
- Live status while jobs refresh (which source is being read) and while looking up who to email (which finder is being checked), streamed from the server
- Settings → System: status of the built-in server and the Python worker, with live logs you can clear, copy or share as a PDF
- Settings → About app: version, build time and commit, and the React Native, Node.js, Python and Scrapy versions inside; checks GitHub for a newer build (also one replaced under the same version), downloads it with a progress bar, verifies it and opens Android's installer (on iPhone it opens the download page)
- Animated launch screen, light and dark themes, 10 languages (English, Hindi, Punjabi, Chinese, Russian, Japanese, Spanish, French, German, Portuguese), both chosen on the first open and later from the icons on the login screen and in Settings
- Settings › Theme: 18 colors (teal is the default) or, on Android 12 and newer, the phone's own; there the launch screen and the app icon change color too. Also a black background for the dark theme
- Import every API key from one JSON file in Settings → API keys
- Tap back twice to exit from the jobs list or the login screen

### Web app
- A setup wizard: AI provider (optional), resume, job preferences, email account with a login check, sending rules, extra job sources
- Every screen of the phone app: jobs, review, outbox, campaigns, templates, contacts, resumes, all settings and the do-not-email list
- The phone app's look: 18 theme colors and an optional black background in Settings → Theme, and on small screens the same tab bar with animated icons
- Shortlist or dismiss a job from the list, with Undo, and check the company websites with a button on the Jobs screen
- Works on phones, in light and dark themes; language and theme are asked on the first visit and can be changed from the icons on the login page and in Settings

### AI is optional everywhere
Gemini, Claude, OpenAI, Groq, OpenRouter, Mistral or DeepSeek, called with plain `fetch`. Skip it and JobBuddy works with templates and rule-based matching. With AI on, resume text and job descriptions are sent to the provider you chose.

## How it is built

```
jobbuddy/
├─ apps/
│  ├─ api/              Express 5 HTTP API (thin layer over packages/core)
│  ├─ web/              Next.js web app (talks to the API through its own server routes)
│  ├─ mobile/           React Native app for Android and iPhone (embeds the API with Node.js 24)
│  └─ scraper/          Optional Python worker (job scraping, email finder)
├─ packages/
│  ├─ shared/           zod schemas + types shared by api, web and mobile
│  ├─ db/               Drizzle schema, migrations, Postgres / PGlite client
│  ├─ core/             business logic: auth, profile, settings, jobs, contacts, outreach, AI
│  └─ config/           shared TypeScript config
└─ docs/DEPLOY.md       hosting guide
```

`apps/mobile` is the React Native app for Android and iPhone; see [apps/mobile/CODE_GUIDE.md](apps/mobile/CODE_GUIDE.md).

| Part | Technology |
|---|---|
| Language | TypeScript (strict) |
| Monorepo | Yarn 4 workspaces + Turborepo |
| API | Express 5, zod validation |
| Database | PostgreSQL (Supabase) in production; PGlite (Postgres in WebAssembly) for local development and tests |
| ORM | Drizzle |
| Email | nodemailer (SMTP), imapflow (IMAP) |
| Mobile | React Native 0.89 (Android and iOS), React Navigation, TanStack Query, zustand + MMKV, Reanimated; Node.js 24 runs the backend on the device (nodejs-mobile-react-native-reborn) |
| Scraper | Python 3.10+ standard library server, BeautifulSoup, dnspython |
| Web | Next.js 16 (App Router), React 19, Tailwind CSS 4, shadcn/ui, TanStack Query, react-hook-form |
| Quality | ESLint, Prettier, Vitest, dependency-cruiser, knip |

**Layers:** `shared ← db ← core ← api`, and `shared ← web`. Each package imports only from the layers below it, and this is enforced by `yarn depcruise`. The web app never imports the database or core; it calls the API. `packages/shared` also holds what both apps show: the theme colors (`@jobbuddy/shared/look`) and the tab icons with their movements (`@jobbuddy/shared/motion`). All business logic lives in `packages/core`, so the same code runs on a laptop, on a server, or inside the phone.

## Getting started

### Requirements
- Node.js 22 or newer
- Yarn 4 (`corepack enable` sets it up)

### Install

```bash
corepack enable
yarn install
```

### Configure

```bash
cp apps/api/.env.example apps/api/.env
```

Fill in the two secrets:

```bash
openssl rand -base64 48   # JWT_SECRET
openssl rand -base64 32   # ENCRYPTION_KEY
```

Keep `ENCRYPTION_KEY` the same forever: stored App Passwords and API keys can only be decrypted with the key that encrypted them.

The default `DATABASE_URL=pglite:./.data/jobbuddy-dev` keeps a local database in a folder, with nothing to install. It is migrated automatically on start.

### Run

```bash
yarn dev            # API on http://localhost:4000, web app on http://localhost:3000
curl localhost:4000/health
```

Open http://localhost:3000, create an account and follow the setup steps.

The web app finds the API through `API_URL` (default `http://localhost:4000`). To change it, copy `apps/web/.env.example` to `apps/web/.env.local`. The browser never talks to the API directly: the web app's own server routes keep the tokens in httpOnly cookies and forward each call.

### Running the scraper (optional)

The scraper is a small Python worker in `apps/scraper` that reads LinkedIn, Naukri, Wellfound, company career pages and the regional job sites (Built In, Job Bank, Jobberman, BrighterMonday), and scrapes company sites for HR emails. The TypeScript API stays the only backend: it calls the worker, merges the results with its own, and works unchanged when the worker is off.

- Prerequisites: Python 3.10+ and `pip install -r apps/scraper/requirements.txt`. Career pages, Built In, Job Bank, Jobberman, BrighterMonday and the Python email finder fetch with [Scrapy](https://scrapy.org) (robots.txt respected on site crawls, one request at a time per site), and Settings says so under each of them; without Scrapy installed the worker falls back to its built-in fetcher.
- Development: set `SCRAPER_URL=http://127.0.0.1:4100` in `apps/api/.env` (see `.env.example`) and run `yarn dev`; it starts the API, the web app and the worker. If Python is not installed the worker prints a notice and the rest keeps running.
- Worker tests (offline): `yarn workspace @jobbuddy/scraper test:py`. They are not part of `yarn test`, so machines without Python are not affected.
- Hosted API: run the worker on the same host (it listens on `127.0.0.1`, port `SCRAPER_PORT`, default 4100), then set `SCRAPER_URL` and the same `SCRAPER_TOKEN` for both the API and the worker. Do not expose the worker publicly.

### Hosting

To run the API and web app on a server and share one account with the phone, follow [docs/DEPLOY.md](docs/DEPLOY.md).

### Use a hosted database (Supabase)

1. Create `apps/api/.env.production` from the example and set `DATABASE_URL` to the **Session pooler** connection string from Supabase (Project → Connect). URL-encode special characters in the password (`@` → `%40`).
2. Apply the migrations:

```bash
yarn db:migrate:prod
```

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | `pglite:<folder>` for local, or a Postgres URL |
| `JWT_SECRET` | yes | Signs access tokens (at least 32 characters) |
| `ENCRYPTION_KEY` | yes | 32-byte base64 key that encrypts stored secrets |
| `PORT`, `HOST` | no | Default `4000`, `0.0.0.0` |
| `WEB_ORIGIN` | no | Allowed browser origin(s) for CORS, comma-separated |
| `AUTO_MIGRATE` | no | Run migrations on start (default: on for PGlite, off for Postgres) |
| `JOBS_SCHEDULER` | no | `on` (default) refreshes jobs every 6 hours for every user with a profile; `off` disables it |
| `OUTREACH_SCHEDULER` | no | `on` (default) sends approved emails every 30 seconds and checks inboxes every 10 minutes; `off` disables both |
| `HUNTER_API_KEY`, `TOMBA_API_KEY`, `TOMBA_SECRET`, `APOLLO_API_KEY`, `GETPROSPECT_API_KEY`, `SKRAP_API_KEY`, `LEADMAGIC_API_KEY`, `PROSPEO_API_KEY`, `SNOV_CLIENT_ID`, `SNOV_CLIENT_SECRET` | no | Email-finder services. A key a user saves in Settings overrides the server's key. |
| `SEARXNG_URL` | no | Optional SearXNG instance (with the `json` format enabled) the scraper worker uses for web email search and company website lookup. Unset: DuckDuckGo's HTML search. |
| `GITHUB_TOKEN` | no | Optional GitHub token (no scopes). The scraper worker uses it for public commit-email and org-member lookups that teach it a company's address format; without it the lower anonymous limit applies. |
| `SCRAPER_URL`, `SCRAPER_TOKEN` | no | Optional Python scraper worker, e.g. `http://127.0.0.1:4100`. The token, if set, must match the worker's `SCRAPER_TOKEN`. Unset: the scraper sources and the contact step are skipped. |
| `SYSTEM_LOGS` | no | `on` (default) or `off`. Settings → System shows the server's and the worker's logs since start (secrets removed). Logs are not per user: set `off` on a shared hosted server; the logs endpoint then answers 403. |
| `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, `JOOBLE_API_KEY`, `FINDWORK_API_KEY` | no | Job-source APIs. |

The web app has one variable, in `apps/web/.env.local`:

| Variable | Required | Purpose |
|---|---|---|
| `API_URL` | no | Where the web app's server routes reach the API (default `http://localhost:4000`). Read on the server only. |

`.env` files are git-ignored. Never commit them.

## API

All routes are under `/api/v1`. Everything except `/auth/*` needs `Authorization: Bearer <accessToken>`.

| Method | Route | Purpose |
|---|---|---|
| POST | `/auth/signup`, `/auth/login` | Create an account / log in, returns user + tokens |
| POST | `/auth/refresh`, `/auth/logout` | Rotate or revoke a refresh token |
| GET | `/me` | Current user and onboarding progress |
| POST | `/account/password` | Change the password (current one required) |
| GET / PUT | `/profile` | Read or save the job-search profile |
| GET | `/settings` | All settings, with secrets masked |
| PUT | `/settings/ai`, `/settings/smtp`, `/settings/sending`, `/settings/providers`, `/settings/jobs` | Save one settings group |
| GET / PUT | `/jobs/sources` | Job sources with on/off state, readiness and last result / turn sources on or off |
| GET / PUT | `/contacts/finders` | Email finders with on/off state and readiness / turn finders on or off |
| POST | `/settings/smtp/test` | Check the saved SMTP login |
| POST | `/settings/ai/test` | Send one short prompt to the saved AI provider |
| GET / POST | `/resumes` | Your resumes / upload one (PDF, 2 MB at most) |
| PATCH / DELETE | `/resumes/:id` | Rename / remove a resume |
| POST | `/resumes/:id/default` | Make a resume the default |
| GET | `/resumes/:id/file` | Download the PDF |
| GET / PUT | `/resume` | Resume details / upload a PDF `{ fileName, contentBase64, publicLink?, text? }` |
| POST | `/resume/parse` | Suggest profile fields from the resume text (AI, or patterns without AI) |
| GET | `/jobs` | Matched jobs. Filters: `bucket`, `status`, `mode` (comma-separated), `q`, `city`; `sort=score\|recent`; cursor pagination with `limit` and `cursor` (send back `nextCursor`) |
| GET | `/jobs/:id` | One job with its description and match reasons |
| POST | `/jobs/refresh` | Fetch all sources now and score new jobs (one refresh per user at a time) |
| GET | `/jobs/refresh/last` | Result of the last refresh |
| GET / POST | `/jobs/site-scan` | Status of the company website check / check all sites again |
| GET | `/jobs/site-scan/sites` | Every company site with its last result |
| GET | `/jobs/site-scan/stream` | Live progress (server-sent events) |
| PATCH | `/jobs/:id/match` | `{ "action": "shortlist" \| "dismiss" \| "undo" }` |
| POST | `/jobs/:id/ai-score` | AI fit score for one job (needs an AI provider) |
| GET / PUT | `/jobs/:id/resume` | Which resume goes with the job's emails, and the one made for it / pick one `{ resumeId }` (`null`: the usual one) |
| POST / DELETE | `/jobs/:id/resume` | Upload a resume for this job alone / remove it |
| GET | `/jobs/:id/resume-matches` | Saved checks of your resumes against this job |
| POST | `/jobs/:id/resume-match` | Check one resume against the job with AI `{ resumeId }` |
| POST | `/jobs/:id/resume/optimize` | The AI writes the resume anew for this job; when it cannot, the answer is a prompt for another AI |
| POST | `/jobs/:id/resume/prompt` | Only that prompt (works without an AI provider) |
| GET | `/jobs/:id/conversation` | Every email sent and received about the job, by the person it went to |
| GET | `/companies/blocked` | Companies whose jobs are left out of the lists |
| PUT / DELETE | `/companies/:id/block` | Block a company, `{ "cancelEmails": true }` also cancels emails waiting to go to it / unblock it |
| POST | `/jobs/import` | Add a job from a link or pasted text |
| GET / POST | `/jobs/boards` | List the company boards that are scanned / add a careers page |
| POST | `/jobs/:id/contacts/discover` | Find HR contacts for the job's company; `{ "force": true }` repeats lookups done in the last 30 days |
| GET | `/jobs/:id/contacts` | Contacts saved for the job's company, best first |
| GET / POST | `/contacts` | Your contacts (`company`, `q`, `limit`, `cursor`) / add one by hand |
| POST | `/contacts/import` | `{ "csv": "…" }` with a header row: `email`, `company` (required), `name`, `role`, `domain` |
| DELETE | `/contacts/:id` | Remove a contact |
| GET / POST | `/templates` | Your templates (starters are added the first time) / add one |
| PUT / DELETE | `/templates/:id` | Change or remove a template (not while a campaign uses it) |
| GET / POST | `/campaigns` | Campaigns with email counts per status (`counts`) and first-email counts per status (`threads`) / create one |
| PATCH | `/campaigns/:id` | Rename, change templates, pause or resume |
| POST | `/campaigns/:id/drafts` | `{ "items": [{ "jobId", "contactId?" }] }` drafts one thread per job; returns what was created and what was skipped and why |
| GET | `/emails` | Emails by `status` (comma-separated) and `campaignId`, with cursor pagination |
| GET / PATCH | `/emails/:id` | One email with its events / edit a draft's subject and body |
| GET | `/emails/:id/conversation` | The conversation this email belongs to |
| POST | `/emails/:id/reply` | Answer a received mail in its thread `{ body, messageId?, resumeId? }`; goes out at once |
| POST | `/emails/:id/rewrite` | Draft the opener again |
| POST | `/emails/approve` | `{ "ids": [...] }` or `{ "campaignId" }` queues drafts to send (needs SMTP settings) |
| POST | `/emails/:id/cancel` | Cancel an email that has not been sent, and its follow-ups |
| GET / POST | `/suppressions` | Addresses that are never emailed / add one |
| DELETE | `/suppressions/:email` | Remove an address from the list |
| GET | `/system/status`, `/system/logs` | Server and worker status / logs since start (secrets removed; off with `SYSTEM_LOGS=off`) |
| DELETE | `/system/logs?runtime=node` | Clear the logs of the `node` server or the `python` worker |
| GET | `/system/logs/pdf?runtime=node` | The same logs as a PDF |
| GET | `/dashboard/summary` | Today's sends and replies, threads waiting for review (`drafts`), approved emails waiting to send (`queued`, follow-ups included), and per-campaign counts |

Request bodies are validated with the zod schemas in `packages/shared`. Errors share one shape: `{ "error": { "code", "message", "details?" } }`.

## Development

| Command | What it does |
|---|---|
| `yarn dev` | Start the API and the web app with reload |
| `yarn workspace @jobbuddy/web build` | Production build of the web app |
| `yarn test` | Run all tests (in-memory PGlite) |
| `yarn typecheck` | TypeScript in every package |
| `yarn lint` / `yarn format` | ESLint / Prettier |
| `yarn depcruise` | Check layer rules and import cycles |
| `yarn knip` | Find unused files, exports and dependencies |
| `yarn check` | All of the above; must pass before merging |
| `yarn db:generate` | Create a migration after changing `packages/db/src/schema.ts` |

To run the API tests against a real Postgres database, set `TEST_DATABASE_URL`. Test users get a random prefix and are deleted afterwards.

**Code conventions**
- Import with aliases, never `../`: inside a package use its own alias (`@core/…`, `@db/…`, `@shared/…`, `@api/…`, `@web/…`); across packages use a public entry (`@jobbuddy/core`, `@jobbuddy/shared/look`).
- Request and response types come from `packages/shared`; don't hand-copy types.
- A pre-commit hook lints and formats staged files.

## Mobile app modes

The mobile app is built in one of two modes, chosen at build time from `LOCAL_API_URL` and `LIVE_API_URL`:

| Mode | Backend | Database |
|---|---|---|
| **local** | Runs inside the app (embedded Node.js) at `127.0.0.1` | Supabase in release builds, on-device PGlite in debug builds |
| **live** | A hosted API at `LIVE_API_URL`; no Node.js in the app | Whatever the hosted API uses |

### Releasing the apps

Push a version tag and GitHub Actions builds both apps with the built-in server, publishes them on the releases page and updates the download links above:

- **Android:** a universal APK plus one per architecture (`arm64-v8a`, `x86_64`)
- **iPhone:** an unsigned IPA with the Python worker

```sh
git tag v1.0.0 && git push origin v1.0.0
```

Installed apps find the new build in Settings → About app → Check for updates. Running a tag's build again replaces its files; the app sees that as an update too, because it compares the files' SHA-256 and upload time, not the version. The Android version code is the build time in minutes, so a newer build always installs over an older one.

The builds read the app's settings from the `MOBILE_ENV` repository secret (the contents of `apps/mobile/.env`). The iPhone build also needs the `PYTHON_APPLE_SUPPORT_URL` secret (the Python for iOS archive).

To run the iPhone app from Xcode instead: `yarn workspace @jobbuddy/mobile ios:release` (see [apps/mobile/CODE_GUIDE.md](apps/mobile/CODE_GUIDE.md)).

## License

JobBuddy is free software under the [GNU Affero General Public License v3.0 only](LICENSE).
