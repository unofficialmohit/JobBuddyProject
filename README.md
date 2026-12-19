# JobBuddy

JobBuddy is a personal job-search assistant. It collects job listings, ranks them against your skills and preferences, finds the hiring contact at each company, and sends personalized cold emails from your own mailbox at a safe pace, tracking replies.

It runs as a **web app**, an **Android app**, and an **API**. The Android app can run the whole backend **inside the phone**, so it works with no server at all.

> **Status:** early development. The backend (accounts, profile, settings, encrypted secrets, job discovery with matching, HR contact discovery, the email engine) the web app and the Android app (debug build, talking to the API on a laptop) are done. Next: the release app with the backend running on the phone. See [PLAN.md](PLAN.md) for the full roadmap.

## Download

<!-- android-download:start -->
The Android app is published on the [releases page](https://github.com/unofficialmohit/JobBuddyProject/releases) once the first version is tagged.
<!-- android-download:end -->

The download is the app with its own built-in server: it works with the laptop off.

## Features

**Available now (API and web app)**
- Email + password accounts with short-lived access tokens and rotating refresh tokens
- Profile: designations, skills, cities, work mode (remote / hybrid / office), salary range, experience
- Settings for an optional AI provider, SMTP / IMAP with an App Password, sending rules (daily limit, delay, time window, follow-ups), and API keys for email-finder and job-source services
- Every secret (App Password, AI key, provider keys) is encrypted at rest with AES-256-GCM and never returned to clients
- Job sources: company job boards (Greenhouse, Lever, Ashby, Workday), remote job boards and feeds, Hacker News "Who is hiring", and the Adzuna, Jooble and FindWork APIs when keys are set (Settings → API keys; Jooble: jooble.org/api/about, FindWork: findwork.dev/developers). With the optional scraper worker running, LinkedIn, Naukri, Wellfound and company career pages are read too, and the worker also scrapes company websites for HR emails as an extra contact-discovery step (merged with the built-in website step). Without the worker these sources show "Needs the scraper worker" and everything else works as before. Duplicates across sources are stored once: company names ignore Inc/Ltd/Pvt/GmbH/LLC and punctuation, titles ignore case and punctuation (seniority stays), a remote or place-less copy matches the same role in a city, and a job already stored from one board is not stored again when another lists it (its missing salary, text and date are filled in). A refresh runs every 6 hours and on demand.
- Add any company's careers page on a supported job board, or paste a job link or the job text
- Matching: an explainable 0–100 score per job (skills, title, experience, location and remote eligibility, salary, freshness) with a reason for every point, sorted into Qualified, Review and Rejected
- Shortlist, dismiss and undo
- HR contacts for a job's company: emails in the job post, the company website (robots.txt respected, one request per second), then Hunter, Tomba, Snov, Apollo and GetProspect when keys are set, and finally guessed inboxes marked unverified. Stops at the first confident contact and never repeats a paid lookup for the same company within 30 days.
- Add contacts by hand or import a CSV

- Resume: upload a PDF (5 MB at most) and fill the profile from its text, with an AI provider or with built-in patterns when there is none
- Optional AI fit score (1–5 with a reason, then apply / consider / skip) on top of the rule-based score
- Templates: starter templates for first emails and follow-ups, with variables (`{{firstName}}`, `{{company}}`, `{{role}}`, `{{opener}}`, `{{mySkills}}` and more). A line whose variable is empty is dropped.
- Campaigns: draft emails for chosen jobs, review and edit each one (or rewrite it), then approve. Drafts skip suppressed addresses, people already emailed, and companies contacted within the cooldown (30 days by default).
- Sending at intervals: daily limit, a random gap between emails, a sending window in your timezone, retries with backoff, and up to 3 follow-ups in the same thread
- Tracking over IMAP: replies stop the follow-ups, bounces and "please don't email me" replies add the address to the suppression list, and auto-replies are ignored
- Every email ends with an opt-out line. A dashboard shows today's sends and replies plus counts for each campaign.
- AI is optional everywhere: skip it and JobBuddy works with templates and rule-based matching

**Web app**
- A setup wizard: AI provider (optional), resume upload that fills in your details, job preferences, email account with a login check, sending rules, and extra job sources (optional)
- Today: what waits for review, what is queued, today's sends and replies, new qualified jobs and campaign results
- Jobs: filter by bucket, status and work mode, search, see the reason behind every point of the score, find contacts, and draft emails for one job or a selection
- Review: read and edit each draft and its follow-ups, rewrite the opener, approve or cancel
- Outbox: every thread with its steps drawn as a line, its status and when the next email goes out
- Campaigns, templates (with a live preview), contacts (add or import a CSV) and all settings, including the do-not-email list
- Works on phones, in light and dark themes

## How it is built

```
jobbuddy/
├─ apps/
│  ├─ api/              Express 5 HTTP API (thin layer over packages/core)
│  └─ web/              Next.js web app (talks to the API through its own server routes)
├─ packages/
│  ├─ shared/           zod schemas + types shared by api, web and mobile
│  ├─ db/               Drizzle schema, migrations, Postgres / PGlite client
│  ├─ core/             business logic: auth, profile, settings, encryption
│  └─ config/           shared TypeScript config
└─ PLAN.md              architecture and roadmap
```

`apps/mobile` is the React Native Android app; see [apps/mobile/CODE_GUIDE.md](apps/mobile/CODE_GUIDE.md).

| Part | Technology |
|---|---|
| Language | TypeScript (strict) |
| Monorepo | Yarn 4 workspaces + Turborepo |
| API | Express 5, zod validation |
| Database | PostgreSQL (Supabase) in production; PGlite (Postgres in WebAssembly) for local development and tests |
| ORM | Drizzle |
| Email | nodemailer (SMTP), imapflow (IMAP) |
| Mobile | React Native 0.89 (Android); nodejs-mobile will run the backend on the device in the release build |
| Web | Next.js 16 (App Router), React 19, Tailwind CSS 4, shadcn/ui, TanStack Query, react-hook-form |
| Quality | ESLint, Prettier, Vitest, dependency-cruiser, knip |

**Layers:** `shared ← db ← core ← api`, and `shared ← web`. Each package imports only from the layers below it, and this is enforced by `yarn depcruise`. The web app never imports the database or core; it calls the API. All business logic lives in `packages/core`, so the same code runs on a laptop, on a server, or inside the phone.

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

The scraper is a small Python worker in `apps/scraper` that reads LinkedIn, Naukri, Wellfound and company career pages, and scrapes company sites for HR emails. The TypeScript API stays the only backend: it calls the worker, merges the results with its own, and works unchanged when the worker is off.

- Prerequisites: Python 3.10+ and `pip install -r apps/scraper/requirements.txt`.
- Development: set `SCRAPER_URL=http://127.0.0.1:4100` in `apps/api/.env` (see `.env.example`) and run `yarn dev`; it starts the API, the web app and the worker. If Python is not installed the worker prints a notice and the rest keeps running.
- Worker tests (offline): `yarn workspace @jobbuddy/scraper test:py`. They are not part of `yarn test`, so machines without Python are not affected.
- Hosted API: run the worker on the same host (it listens on `127.0.0.1`, port `SCRAPER_PORT`, default 4100), then set `SCRAPER_URL` and the same `SCRAPER_TOKEN` for both the API and the worker. Do not expose the worker publicly.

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
| `HUNTER_API_KEY`, `TOMBA_API_KEY`, `TOMBA_SECRET`, `APOLLO_API_KEY`, `GETPROSPECT_API_KEY`, `SNOV_CLIENT_ID`, `SNOV_CLIENT_SECRET` | no | Email-finder services. A key a user saves in Settings overrides the server's key. |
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
| GET / PUT | `/profile` | Read or save the job-search profile |
| GET | `/settings` | All settings, with secrets masked |
| PUT | `/settings/ai`, `/settings/smtp`, `/settings/sending`, `/settings/providers` | Save one settings group |
| POST | `/settings/smtp/test` | Check the saved SMTP login |
| POST | `/settings/ai/test` | Send one short prompt to the saved AI provider |
| GET / PUT | `/resume` | Resume details / upload a PDF `{ fileName, contentBase64, publicLink?, text? }` |
| POST | `/resume/parse` | Suggest profile fields from the resume text (AI, or patterns without AI) |
| GET | `/jobs` | Matched jobs. Filters: `bucket`, `status`, `mode` (comma-separated), `q`, `city`; `sort=score\|recent`; cursor pagination with `limit` and `cursor` (send back `nextCursor`) |
| GET | `/jobs/:id` | One job with its description and match reasons |
| POST | `/jobs/refresh` | Fetch all sources now and score new jobs (one refresh per user at a time) |
| GET | `/jobs/refresh/last` | Result of the last refresh |
| PATCH | `/jobs/:id/match` | `{ "action": "shortlist" \| "dismiss" \| "undo" }` |
| POST | `/jobs/:id/ai-score` | AI fit score for one job (needs an AI provider) |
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
| POST | `/emails/:id/rewrite` | Draft the opener again |
| POST | `/emails/approve` | `{ "ids": [...] }` or `{ "campaignId" }` queues drafts to send (needs SMTP settings) |
| POST | `/emails/:id/cancel` | Cancel an email that has not been sent, and its follow-ups |
| GET / POST | `/suppressions` | Addresses that are never emailed / add one |
| DELETE | `/suppressions/:email` | Remove an address from the list |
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
- Import with aliases, never `../`: inside a package use its own alias (`@core/…`, `@db/…`, `@shared/…`, `@api/…`, `@web/…`); across packages use the public entry (`@jobbuddy/core`).
- Request and response types come from `packages/shared`; don't hand-copy types.
- A pre-commit hook lints and formats staged files.

## Android app modes

The mobile app is built in one of two modes, chosen at build time from `LOCAL_API_URL` and `LIVE_API_URL`:

| Mode | Backend | Database |
|---|---|---|
| **local** | Runs inside the app (embedded Node.js) at `127.0.0.1` | Supabase in release builds, on-device PGlite in debug builds |
| **live** | A hosted API at `LIVE_API_URL`; no Node.js in the app | Whatever the hosted API uses |

### Releasing the Android app

Push a version tag and GitHub Actions builds the app with the built-in server, publishes it on the releases page and updates the download link above:

```sh
git tag v1.0.0 && git push origin v1.0.0
```

The build reads the app's settings from the `MOBILE_ENV` repository secret (the contents of `apps/mobile/.env`).

## License

JobBuddy is free software under the [GNU Affero General Public License v3.0 only](LICENSE).
It builds on open-source work, which will be credited in `THIRD_PARTY_NOTICES.md`.
