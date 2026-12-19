# JobBuddy: Build Plan

Job finding + cold email platform. Monorepo with a **React Native app**, a **Next.js web app**, and an **Express (TypeScript) backend**. In release builds the backend also runs **inside the phone**.

---

## 1. Key decisions (summary)

| Topic | Decision | Why |
|---|---|---|
| Backend framework | **Express 5 + TypeScript** (not NestJS) | The in-phone runtime (nodejs-mobile) ships **Node 18.20.4**. NestJS 12 needs Node ≥ 20.19 and is ESM-only, so it cannot run on the phone. Express 5 runs on Node 18. |
| Mobile | **React Native 0.89** (Community CLI, bare, not Expo), **built from the Maalem app template** (local copy) with updated libraries only | nodejs-mobile needs native project access. Expo SDK 59 (the one with RN 0.89) is not out yet. Maalem already runs RN 0.89 with a proven setup. |
| App ID | **`com.unofficialmohit.jobbuddy`** (Android `applicationId` + iOS bundle identifier) | Chosen by owner. |
| Mobile state & data | **React Navigation 7** · **Zustand 5** (+ immer, MMKV persist) · **TanStack Query 5** · **react-hook-form + zod 4** · **axios** | Same stack as Maalem; server state in TanStack Query, client state in Zustand. |
| Web | **Next.js 16.5** (App Router) | Latest stable line (16.x is Active LTS). |
| Monorepo | **Yarn 4 workspaces (`nodeLinker: node-modules`) + Turborepo** | Shared types/logic across app, web, api. |
| Database | **Release app → always your Supabase (Postgres).** **Debug → local DB** on the laptop (PGlite file, zero install) | Owner's decision. One schema (Drizzle `pg-core`) works on both drivers (verified on device in Phase 0). Dev data never touches the real Supabase. |
| ORM | **Drizzle ORM** | `node-postgres` (Supabase) and `PGlite` (dev) drivers with the same schema; light; pure JS. |
| Auth | Own email + password (bcryptjs) + JWT access/refresh | Must work offline inside the phone, so Supabase Auth is not used. |
| Email | **nodemailer** (SMTP + App Password) + **imapflow** (IMAP for replies/bounces) | Both pure JS, run on Node 18. |
| AI | Optional. Gemini / Claude / OpenAI / Groq / OpenRouter / Mistral / DeepSeek via plain `fetch` (no SDKs) | Skip → all AI features hidden. Plain fetch avoids SDK Node-version issues on the phone. |
| App design skill | **ui-ux-pro-max** | Design intelligence with a **React Native** stack: style, palette, font pairing and UX rules, generated into a design system. Needs Python 3. |
| Web design skill | **design-taste-frontend** | Art direction, reference images and a browser check, against generic AI pages. |
| Repolish skill (web + app) | **impeccable** | Runs **after** a screen or page is built: `/impeccable critique`, `audit`, `polish`, `distill`. On the app, only its typography, color, spacing and "no AI slop" rules apply (its CSS detector rules don't fit RN StyleSheets). |
| Shared brand | One set of tokens (palette, type scale, spacing, radius) | Chosen once in Phase 5 with design-taste-frontend ("pine and paper": a pine rail, warm paper ground, Figtree, state colours only where they mean something). They live as CSS variables in `apps/web/src/app/globals.css`; Phase 6 copies the same values into the app theme, so web and app look like one product. |
| Backend skills | **supabase-postgres-best-practices** + **backend-patterns** | Loaded before any schema, migration, query or API work. Postgres rules: RLS on every table, indexed foreign keys, check constraints for enum-like text, time-ordered UUIDv7 keys for high-volume tables, batched `ON CONFLICT` writes, cursor pagination. Backend patterns: repository + service layers, no N+1 queries, transactions, centralized errors. |
| Web code skill | **vercel-react-best-practices** | React / Next.js performance rules (data fetching, bundle size, re-renders), used while writing the web app (Phase 5). |
| App code skill | **vercel-react-native-skills** | React Native performance rules (lists, animations, native modules), used while writing the mobile app (Phase 6). |
| Install | Sources and install commands for all skills | `THIRD_PARTY_NOTICES.md` → Development tools. Installed locally on the dev machine, never committed. |

> **Phase 0 results (19 Dec 2026, release APK on Samsung S24, RN 0.89.1 + nodejs-mobile 18.20.4):** ✅ Node starts in ~0.7 s · ✅ RN → `http://127.0.0.1:4000` works in release (localhost-only cleartext config) · ✅ **Express 5.3** (incl. route params) · ✅ PGlite (data survives app reinstall-over-update) + Drizzle · ✅ fetch to job APIs · ✅ **nodemailer 10.6** TLS to smtp.gmail.com · ✅ **imapflow 2.15** TLS + IMAP handshake to imap.gmail.com · ✅ bcryptjs, AES-256-GCM. Still to do: foreground service, real send with an App Password.
>
> **Rules learned (mandatory for the embedded build):**
> 1. The device Node has **no ICU** (`Intl` undefined, `\p{…}` regex unsupported, `String.normalize` is a no-op). → Backend is **bundled with esbuild** (`target node18`, `supported: {'regexp-unicode-property-escapes': true}`), then **Babel `transform-unicode-property-regex` + `transform-unicode-sets-regex`** rewrites those regexes. Server code must not use `Intl` (format dates on the client).
> 2. **Shim Node 20 globals** at the entry: `globalThis.crypto ??= require('crypto').webcrypto`.
> 3. Ship **one bundled `main.js`** (+ PGlite as a real package **only in debug `android:local`**, it loads its `.wasm`; release uses Supabase via `pg`, so no PGlite). Never ship raw `node_modules`: Android's asset packager silently drops folders starting with `_` (crashed with Hono). Bundle went 56 MB → 30 MB.
> 4. Library "engines: node >= 20" labels were conservative for nodemailer/imapflow; each new dependency is still checked on the device.
> 5. **Hono is out** (needs Node 22). Express 5 stays.
> 6. Mac build tip: run Gradle with `ulimit -n 65536` (hit "Too many open files").
> 7. **ABIs:** nodejs-mobile 18 ships libnode only for `arm64-v8a`, `armeabi-v7a` and `x86_64`. Set `reactNativeArchitectures=armeabi-v7a,arm64-v8a,x86_64` in `android/gradle.properties`; the RN default also lists 32-bit `x86`, which fails with "libnode.so missing". libnode is ~47 MB **per ABI**, so `release:local` APKs build only `arm64-v8a` (`-PreactNativeArchitectures=arm64-v8a`, ~75 MB; all three ABIs = 202 MB). The AAB (`bundle:local`) keeps all three, since Play splits them per device.
> 8. `pg` is bundled with `pg-native` marked external (optional native driver, never loaded).
> 9. **After changing the package ID or app name**, delete `android/build/generated/autolinking`, `android/app/build/generated/autolinking` and `android/app/build/generated/assets/react` before building. Gradle otherwise reuses stale generated code ("package … does not exist") and an old JS bundle ("… has not been registered").
>
> **Phase 0 was a must.** nodejs-mobile-react-native (v18.20.4, last release Oct 2024) has not been verified against RN 0.89's New Architecture. We prove it works before building on it (see §11).

---

## 2. Monorepo structure

```
jobbuddy/
├─ apps/
│  ├─ api/                 # Express 5 server (thin): HTTP, starts scheduler
│  │  ├─ src/main.ts       # normal Node entry (debug / hosted)
│  │  ├─ src/mobile.ts     # phone entry (listens on rn-bridge for boot config)
│  │  └─ esbuild.mobile.ts # bundles api → apps/mobile/nodejs-assets/nodejs-project/main.js (target node18)
│  ├─ web/                 # Next.js 16.5 (App Router, Tailwind v4, shadcn/ui)
│  └─ mobile/              # React Native 0.89 (TypeScript), Maalem-based template (see §9)
│     ├─ android/ ios/
│     ├─ nodejs-assets/nodejs-project/   # generated bundle; git-ignored except package.json
│     └─ src/              # feature-first layout (see §9.3)
├─ packages/
│  ├─ core/        # ALL business logic (Node 18 compatible): jobs, matching, contacts, campaigns, mailer, ai, scheduler
│  ├─ db/          # Drizzle schema, migrations, client factory: createDb({ kind: 'pg' | 'pglite' })
│  ├─ shared/      # zod schemas, TS types, enums, typed API client (used by web + mobile)
│  └─ config/      # tsconfig, eslint, prettier presets
├─ data/
│  └─ companies/   # seed lists of company job boards (Greenhouse/Lever/Ashby) with attribution
├─ THIRD_PARTY_NOTICES.md
├─ turbo.json  .yarnrc.yml (nodeLinker: node-modules for RN/Metro)
└─ PLAN.md
```

Rule: **`apps/api` contains no business logic.** It wires `packages/core` to HTTP. The same core runs on a laptop, a cloud server, or inside the phone.

### 2.1 Clean structure rules (all apps)
These are enforced by lint and checked at the end of every phase.

1. **Feature-first.** Code is grouped by feature (`jobs`, `contacts`, `campaigns`…), not by file type. Shared building blocks go in `components/ui`, `lib`, `hooks`.
2. **One public door per feature.** Each feature exports through its own `index.ts`. Other code imports `@/features/jobs`, never `@/features/jobs/components/JobCard`. Enforced with ESLint `no-restricted-imports` + `dependency-cruiser` (also blocks circular imports).
3. **Dependency direction:** `app → navigation → features → components/ui → theme/lib`. Lower layers never import upper ones. `packages/*` never import from `apps/*`.
4. **Single source of truth for types:** request/response types and zod schemas live in `packages/shared` and are reused by api, web and mobile. No hand-copied types.
5. **Small files.** Screens/components aim for ≤ 200 lines. When bigger, split into sub-views (`JobCard/Header.tsx`, `JobCard/Skills.tsx`).
6. **Container / View split** (from Maalem): `index.tsx` holds data, hooks, navigation; `XxxView.tsx` is pure UI with props only.
7. **Naming:** `PascalCase` components/folders, `camelCase` hooks (`useJobs`), files match their export. No `utils2.ts`, `helpers/misc.ts`.
8. **No dead code.** Unused exports flagged by `knip`. No commented-out blocks.
9. **Path aliases, never `../` imports.** Inside a package use its own alias: `@shared/*`, `@db/*`, `@core/*`, `@api/*` (`@api-test/*` for API tests), `@/…` in mobile and web. Across packages use only the public entry `@jobbuddy/<pkg>`. Defined in `packages/config/tsconfig.base.json` with `${configDir}` paths (they resolve the same for tsc, ESLint and Vitest), repeated in `packages/config/tsconfig.tools.json` for dependency-cruiser. Enforced per workspace by ESLint `no-restricted-imports` in `eslint.config.mjs`.
10. **Same tooling everywhere:** TypeScript 6 strict, ESLint 10 flat config with type-aware typescript-eslint, Prettier 3 (markdown excluded), dependency-cruiser (layers `shared ← db ← core ← api`, no cycles, no devDependencies in runtime code), knip, husky + lint-staged. **`yarn check`** runs lint → format:check → typecheck → test → depcruise → knip and must pass before a phase ends.

---

## 3. Runtime modes (how the app finds its backend)

The mode is chosen **at build time** with two variables in `apps/mobile/.env`:

```
LIVE_API_URL=http://localhost:4000        # laptop in dev (adb reverse), later https://api.<your-domain>
LOCAL_API_URL=http://127.0.0.1:4000       # server embedded in the app (must be 127.0.0.1/localhost)
```

| Command | Build | Node.js in app? | App calls | Database | APK size (arm64, Phase 0) |
|---|---|---|---|---|---|
| `npm run android` | debug | no | `LIVE_API_URL` (your laptop) | laptop API → **local PGlite file** | – |
| `npm run android:local` | debug | **yes** | `LOCAL_API_URL` | **PGlite on the phone** (dev data) | – |
| `npm run release:live` / `bundle:live` | release APK / AAB | **no** | `LIVE_API_URL` (hosted server) | hosted API → **Supabase** | **17.7 MB** |
| `npm run release:local` / `bundle:local` | release APK / AAB | **yes** | `LOCAL_API_URL` | embedded server → **Supabase** (`DATABASE_URL` from `.env`) | below Phase 0's 74.2 MB (that build included PGlite, which release no longer ships); re-measured in Phase 7 |

How it works (verified on the S24 in Phase 0, both modes):
1. `scripts/api-mode.js <local|live>` reads `.env`, validates the URL, and writes `src/config/api.generated.ts` (`API_MODE`, `API_URL`, `EMBEDDED_PORT`) + `.api-mode.json`.
2. `react-native.config.js` reads `.api-mode.json`: in **live** mode it unlinks `nodejs-mobile-react-native` (`platforms: { android: null, ios: null }`), so `libnode.so` and the server bundle are **not packaged**. The script clears the Gradle autolinking cache when the mode changes.
3. In **local** mode the script also rebuilds the embedded server bundle (esbuild + Babel, see Phase 0 rules).
4. `src/backend/getBaseUrl.ts` → live: returns `LIVE_API_URL`; local: lazily `require`s nodejs-mobile, starts `main.js --port=<port from LOCAL_API_URL>`, waits for `ready`, returns `LOCAL_API_URL`. The rest of the app only ever calls `getBaseUrl()`.
5. Network security: release allows plain HTTP **only** to `127.0.0.1`/`localhost` (a hosted `LIVE_API_URL` must be `https`); debug allows HTTP everywhere (`src/debug/res/xml/network_security_config.xml`).
6. Generated files (`api.generated.ts`, `.api-mode.json`, `.env`, the server bundle) are git-ignored.

```
 Web app ─────► apps/api (local in dev, hosted in prod)
```

Details:
- Phone server binds **127.0.0.1 only** (not reachable from Wi-Fi). Android `network_security_config.xml` allows cleartext **only** for `127.0.0.1`/`localhost`.
- Server-level secrets:
  - **live/hosted** → `ENCRYPTION_KEY` and `JWT_SECRET` from `apps/api/.env` (server side, never in the app).
  - **local (embedded)** → `ENCRYPTION_KEY` and `JWT_SECRET` from **`apps/mobile/.env`** (owner's decision, "env only for now"). `scripts/api-mode.js local` validates them (key = 32 bytes base64) and writes them into `api.generated.ts`; the app passes them to the embedded server in the **first bridge message** (never on the command line, never logged). In `live` mode they are **not** written into the app.
  - Accepted trade-off: in `local` builds the key is inside the APK/IPA, so anyone with the app file could extract it. Fine for a private app.
  - **Later options (not now):** a master key typed after each reinstall (+ `react-native-keychain` to remember it), or the hosted backend handing out the key after login. Either only changes where the embedded server gets `ENCRYPTION_KEY`; the encryption code stays the same.

**Secret encryption (App Password, AI key, job/email-finder API keys)**
- **AES-256-GCM** (reversible, authenticated) with `ENCRYPTION_KEY` (32 bytes, from `.env`: `apps/api/.env` when hosted, `apps/mobile/.env` in local mode). Verified on the phone in Phase 0.
- One helper in `packages/core/security/secrets.ts`: `encryptSecret(plain) → "v1:<iv>:<tag>:<ciphertext>"` (base64 parts, fresh 12-byte IV per value) and `decryptSecret(stored) → plain`. The `v1:` prefix allows key rotation later.
- **Encrypt on write:** the settings service encrypts before the DB insert/update. The DB never holds a plain App Password.
- **Decrypt on use only:** the mailer (SMTP send), IMAP poller and AI client call `decryptSecret()` right before connecting. Nothing else decrypts.
- **Never sent back to clients:** `GET /settings/smtp` returns `{ user, host, …, hasPassword: true, passwordHint: "••••abcd" }`. To change it the user types a new one. Logs and error messages redact secrets.
- **Wrong or missing key:** decrypt fails with a clear error. The app shows "Re-enter your App Password" instead of crashing.
- **Keep the same `ENCRYPTION_KEY`** in `.env` across builds and reinstalls: backups and Supabase data then always decrypt. Changing it means saved secrets must be re-entered (or re-encrypted with a migration script).
- **Per-user settings** (AI key, Gmail address + App Password, profile, sending rules) are entered by each user **in onboarding, right after signup**, and saved in the database. **Secrets are encrypted** (see "Secret encryption" below). Same in local and live mode. So the "env questions" in release mode are just the normal onboarding wizard, plus one extra question: where to store data.
- **Android background:** while a campaign is sending, the app runs a **foreground service** with a notification ("JobBuddy: 12/25 sent today"). This keeps the Node thread alive. The user is asked once to disable battery optimization.
- **iOS limitation:** iOS does not allow long-running background servers. On iPhone, sending only happens while the app is open, or the app points to a hosted backend. Android is the primary target for the in-phone server.

---

## 4. First-run flow (release build)

Every step validates before moving on. "Skip" is offered where marked.

| Step | Screen | Fields | Notes |
|---|---|---|---|
| 1 | **Create account / Log in** | Email, password, confirm | bcryptjs hash; JWT stored in MMKV (same as Maalem). |
| 2 | **AI provider** | Provider (Gemini, Claude, OpenAI, Groq, OpenRouter, Mistral, DeepSeek), API key, model (dropdown with defaults), **[Test key]** | **[Skip]** → `ai.enabled=false`, all AI buttons hidden. |
| 3 | **Resume** | Upload PDF **(recommended)** + optional public link (Drive/portfolio) | PDF is attached to emails and its text is extracted for matching. If AI is on: auto-fill skills/experience from the resume. The link is inserted into the email signature. Both supported. |
| 4 | **Your details** | Name, email, phone, LinkedIn, GitHub, portfolio · **Designations** (chips: "React Native Developer", "Full Stack Developer") · **Skills / tech stack** (chips) · Experience (years + months) · Cities (chips) · Work mode (multi: Remote / Hybrid / Office) · Salary range (min, max, currency, per month/year) · Job type (full-time / contract / internship) · Notice period · Open to relocation | Skills is the most important field for matching. |
| 5 | **Email account** | Preset (Gmail / Outlook / Zoho / Custom) → SMTP host, port, security, username, **App Password**, From name, Reply-to · IMAP host/port (auto-filled from preset) · **[Send test email]** | IMAP uses the same App Password to detect replies and bounces. Gmail: requires 2-Step Verification, then generate an App Password. |
| 6 | **Sending rules** | Daily limit (default **20**), random delay between emails (default **3–8 min**), sending window (default **Mon–Fri 10:00–17:00**), timezone, follow-ups (default **2**, at **+3** and **+7** days), stop on reply (on) | Protects the account from spam flags. |
| 7 | **Optional API keys** | Adzuna (app id/key), Careerjet, Hunter.io, Tomba, Apollo, Snov.io, GetProspect | **[Skip]**. Unlocks more job sources and better HR email finding. |

No "where to keep data" step: the database is fixed per build (release → Supabase, debug → local). Debug build, web and release all use the **same wizard**.

---

## 5. Features

### 5.1 Job discovery (`packages/core/jobs`)
Source adapters implement `fetchJobs(query) → NormalizedJob[]`. A scheduler runs them every 6 h, plus a "Refresh now" button.

| Source | Type | Key? |
|---|---|---|
| Greenhouse / Lever / Ashby public board APIs (per-company list) | Official JSON | No |
| Workday career sites | Public JSON | No |
| Remotive, RemoteOK, Jobicy, Himalayas, Arbeitnow | Public APIs | No |
| We Work Remotely | RSS | No |
| HN "Who's Hiring" | Algolia HN API | No |
| Adzuna (supports India `in`) | Official API | Yes (free) |
| Careerjet | Official API | Yes (free) |
| Paste a job link / text | Manual | No |

**Excluded on purpose:** scraping LinkedIn, Indeed, Glassdoor, Naukri (scraper libraries). It is against their terms, it breaks often, and it risks blocks.

Pipeline: fetch → normalize → **relevance pre-filter** (title vs. designations, before any detail call) → **dedupe** (company + normalized title + location hash; the company's own board wins over aggregators) → store → match → archive jobs posted over 30 days ago or not seen for 21 days.

**Built in Phase 2:**
- Company boards: a seed list in code (`seed-boards.ts`, each checked to list engineering jobs in India) plus careers pages users add (`POST /jobs/boards`). Greenhouse fetches the light list, then details only for relevant titles. Workday filters to the user's country with the board's own country facet.
- Paste a link: the job board's API for known boards, then the page's schema.org `JobPosting`, then the pasted text.
- One refresh per user at a time (lock row in `scheduler_locks`). The scheduler checks every 15 min and refreshes users whose last refresh is over 6 h old; a lock keeps two runners (laptop, server, phone) from doing it twice.
- New jobs are scored once per user; saving the profile rescores everything in the background.
- Lists use cursor (keyset) pagination: `limit` + `cursor` → `nextCursor`.

### 5.2 Matching (`packages/core/matching`)
- **Deterministic score 0–100** (always on, explainable):
  title ↔ designations (30), skills overlap with a synonym map e.g. `reactjs = react.js = react` (35), experience fit (15), location/work mode (10), salary overlap if given (5), freshness (5).
- Buckets: **Qualified (≥70) / Review (45–69) / Rejected (<45)**, with a "why" list shown on each card.
- Hard limits cap the score: a remote job restricted to other countries, or on-site abroad without relocation, can't go above Rejected; a non-software role is capped too. Penalties for seniority well above the user's experience.
- Missing data is never a mismatch: unknown salary, experience or skills get a neutral share of the points.
- Text handling runs without ICU (the phone's Node has none): accents are folded with a table, salaries are read from text only near pay words.
- **AI score (optional):** 1–5 rubric with a short reasoning, run only on Qualified + Review jobs to save tokens.
- User actions: Shortlist / Dismiss / Undo (triage).

### 5.3 HR contact discovery (`packages/core/contacts`)
Waterfall, stops at the first confident hit:
1. Emails written in the job description (regex).
2. Company domain → crawl `/careers`, `/contact`, `/about`, `/jobs` pages for emails (respect robots.txt, 1 req/s per domain).
3. Hunter.io → Tomba → Snov.io → Apollo → GetProspect, if keys were given.
4. Pattern guess (`careers@`, `hr@`, `jobs@`, `talent@`, `first.last@`) with an **MX record check only**, marked **"unverified"**.
5. Manual add / CSV import.

**Not done:** SMTP RCPT probing (gets your IP/domain blocked), LinkedIn scraping.

Each contact stores: name, role, email, source, confidence (high/medium/low), verified flag, company.

**Built in Phase 3:**
- Contacts are private to the user who found or added them (unique per user + email). A second find of the same email keeps the better confidence and fills in name and role.
- Company domain: the company row, else links and emails in the posting (job boards, social sites and free mail never count), else Hunter finds it from the company name.
- Finder services (official APIs): Hunter domain search, Tomba domain search, Snov async domain search (start → poll), Apollo free people search by hiring titles, then at most two paid email reveals. GetProspect free people search by hiring titles, then at most two paid email finds (a miss costs nothing; the finder can take over a minute, so it gets a 95 s timeout).
- `contact_lookups` remembers which step ran for a user + company; paid and slow steps are not repeated within 30 days unless forced.
- Mail-server check: system DNS, falling back to DNS-over-HTTPS (the phone's Node may have no resolver). Pattern guesses (careers@, hr@, jobs@) only when nothing real was found.

### 5.4 Cold email campaigns (`packages/core/campaigns`, `mailer`)
- **Templates** with variables: `{{firstName}} {{company}} {{role}} {{mySkills}} {{matchReasons}} {{resumeLink}}` + signature. Starter templates included.
- **AI personalization (optional):** "Rewrite for this job" makes a unique opener from the job description and resume.
- **Review queue:** drafts → approve one, approve all, or edit. Nothing is sent without approval.
- **Attachments:** resume PDF (toggle per campaign).
- **Every email** has a plain-text part and a one-line opt-out ("Reply 'no' and I won't email again").

**Sending engine** (runs inside `core/scheduler`, ticks every 30 s):
- Picks due emails while respecting the daily cap, sending window, timezone and random jitter.
- **Lease lock in DB** (`scheduler_locks`) so that if the phone and a hosted server share one Supabase DB, only one of them sends.
- nodemailer pooled transport; retry with backoff on temporary errors (4xx); mark `failed` on permanent ones (5xx).
- **Dedupe guard:** never email the same address twice, or the same company more than once in 30 days (configurable). Global **suppression list**.

**Tracking** (IMAP poll every 10 min):
- Replies are matched by `In-Reply-To` / `References` → `replied`, and follow-ups stop.
- Bounce notices (DSN) → `bounced`, and the address is added to the suppression list.
- Opens: **off by default.** They need a public URL for the tracking pixel (impossible on the phone server), they hurt deliverability, and Apple Mail inflates them. Only enable on a hosted backend with `PUBLIC_BASE_URL`.

**Email status lifecycle:**
```
draft → approved → scheduled → sending → sent ─┬─► replied (stop follow-ups)
                                   │           ├─► bounced (suppress)
                                   └─► failed  ├─► opened (hosted only)
                                               └─► follow_up_scheduled → … → completed
any → cancelled · unsubscribed (via reply "no" / manual)
```

**Built in Phase 4:**
- One row per email: a thread is the first email (step 0) plus up to 3 follow-ups (steps 1–3) that share its `thread_id`. Statuses: `draft → queued → sending → sent → replied | bounced`, with `failed` and `cancelled` ending a thread early. Follow-ups are drafted with the first email, stay unscheduled until it is sent, and are scheduled from the campaign's follow-up gaps.
- Drafting skips a job when there is no contact, the address is suppressed or already has a live thread (a partial unique index enforces one live thread per address), or the company was emailed within `companyCooldownDays` (default 30).
- Templates render with `{{variables}}`; a line whose variables come out empty is dropped, and team inboxes get "Hi there" instead of "Hi HR". The opener is written by the AI provider when one is set (one role match and one proof point from the resume, nothing invented, no flattery), otherwise from rules. Any AI error falls back to rules and is counted in the result.
- Sending runs every 30 s under the `outreach:send` lock: sending window in the user's timezone (fixed offsets when the phone's Node has no `Intl`), daily cap, a per-email gap between the min and max delay, then suppression and thread checks right before the send. Mail-server errors are sorted into retry (up to 3 attempts, 10 → 20 → 40 min), bounced (unknown user, which suppresses the address) and failed. An email stuck in `sending` for 10 min is marked failed.
- Inbox check every 10 min under the `outreach:inbox` lock reads only new messages (UID + UIDVALIDITY saved in `user_settings.imap_state`), matches replies by `In-Reply-To` / `References` (then by sender address), ignores auto-replies and delay notices, and treats a short "no / please don't email me" reply as an opt-out.
- Resume: PDF upload (5 MB max), profile suggestions from its text by AI or by patterns. AI fit score: 1–5 over CV match, role alignment, pay (only when stated), work setup and red flags, with apply ≥ 4, consider ≥ 3, else skip.
- AI providers by plain `fetch` (no SDKs, the phone runs Node 18): Claude, Gemini, OpenAI, Groq, OpenRouter, Mistral, DeepSeek.

### 5.5 Dashboard
Today: sent / remaining cap / replies / bounces. Funnel per campaign: drafted → sent → replied. Per-contact timeline. CSV export.

### 5.6 Account and data
- Sign up, log in, log out, change password.
- Forgot password: hosted mode via system SMTP (`SYSTEM_SMTP_*`); local mode: "reset app" (wipes local data).
- **Data survives reinstall automatically** (it lives in Supabase). Optional **Export** (CSV of jobs/contacts/emails + JSON dump) as an extra copy, since the Supabase free plan has no automatic backups. Encrypted settings decrypt as long as the same `ENCRYPTION_KEY` is used (see §3 "Secret encryption").
- Delete account (removes all data).

---

## 6. Data model (Drizzle, `packages/db`)

```
users                (id, email unique, password_hash, created_at)
refresh_tokens       (id, user_id, token_hash, expires_at, revoked_at)
profiles             (user_id, name, phone, links jsonb, designations text[], skills text[],
                      experience_months, cities text[], work_modes text[], salary_min, salary_max,
                      salary_currency, salary_period, job_types text[], notice_days, relocate bool)
resumes              (id, user_id, file_path|bytes, file_name, text, public_link, is_primary)
user_settings        (user_id, ai_provider, ai_model, ai_key_enc, smtp jsonb { host, port, secure, user, from_name,
                      reply_to, pass_enc }, imap jsonb, imap_state jsonb, sending_rules jsonb, api_keys_enc jsonb, timezone)
                      -- *_enc columns hold "v1:<iv>:<tag>:<ciphertext>" (AES-256-GCM)
companies            (id, name, domain, ats_type, ats_slug, careers_url)
jobs                 (id, source, external_id, company_id, title, location, work_mode, salary_*,
                      description, url, posted_at, hash unique, fetched_at, archived)
job_matches          (user_id, job_id, score, bucket, reasons jsonb, matched_skills, missing_skills,
                      ai_score numeric(2,1), ai_reason, ai_scored_at, status, previous_status)
refresh_runs         (id, user_id, trigger, result jsonb, created_at)
contacts             (id, user_id, company_id, name, role, email, source, confidence, verified, source_url)
contact_lookups      (user_id, company_id, step, found, checked_at)
templates            (id, user_id, name, subject, body, kind: initial|follow_up)
campaigns            (id, user_id, name, template_id, follow_up_template_ids uuid[], attach_resume, status)
outbound_emails      (id, user_id, campaign_id, thread_id, step, contact_id, company_id, job_id, to_email,
                      subject, body, status, scheduled_at, sent_at, message_id, error, attempts)
email_events         (id, email_id, user_id, type, detail jsonb, created_at)
suppressions         (user_id, email, reason, created_at)   -- primary key (user_id, email)
scheduler_locks      (name, holder, expires_at)
app_logs             (id, level, scope, message, meta jsonb, at)
```

---

## 7. API (Express 5, `/api/v1`)

```
POST /auth/signup | /auth/login | /auth/refresh | /auth/logout      GET /me
GET/PUT /profile           GET/PUT /resume (base64 PDF)   POST /resume/parse
GET/PUT /settings/ai       POST /settings/ai/test
GET/PUT /settings/smtp     POST /settings/smtp/test
GET/PUT /settings/sending
GET /jobs?bucket=&status=&mode=&q=&city=&sort=&limit=&cursor=   GET /jobs/:id
POST /jobs/refresh   GET /jobs/refresh/last   POST /jobs/import   GET/POST /jobs/boards
PATCH /jobs/:id/match (shortlist/dismiss/undo)   POST /jobs/:id/ai-score
POST /jobs/:id/contacts/discover   GET /jobs/:id/contacts   GET/POST /contacts   POST /contacts/import   DELETE /contacts/:id
GET/POST /templates   PUT/DELETE /templates/:id
GET/POST /campaigns   PATCH /campaigns/:id   POST /campaigns/:id/drafts   POST /emails/approve (bulk)
GET /emails?status=&campaignId=   GET/PATCH /emails/:id   POST /emails/:id/rewrite   POST /emails/:id/cancel
GET/POST /suppressions   DELETE /suppressions/:email
GET /dashboard/summary   GET /export/csv
GET /health
```
Validation via shared zod schemas. Security: custom security-headers middleware (helmet 9 needs Node 22, but the phone runs Node 18), rate limit on auth, CORS allow-list (web origin + none needed for phone).

---

## 8. Web app (Next.js 16.5)
- Tailwind v4 + shadcn/ui, designed with **design-taste-frontend**: it sets the art direction and the shared brand tokens, and its browser check reviews each page. After each page is built, **impeccable** repolishes it (`/impeccable critique`, `audit`, `polish`).
- Talks to the API through **Next route handlers as a proxy (BFF)** so auth cookies are httpOnly and same-origin.
- Pages: `/login` `/signup` `/onboarding` `/dashboard` `/jobs` `/jobs/[id]` `/contacts` `/campaigns` `/campaigns/[id]` `/review` `/outbox` `/templates` `/settings`.
- **Important:** the web app cannot reach a server running inside your phone. To see the same data on web and phone, both use **Supabase** (release app always does), and the web app needs the API **hosted** somewhere (Render / Railway / Fly.io / AWS Lightsail).
- Web state: TanStack Query (server data), Zustand (UI state only), react-hook-form + shared zod schemas.

```
apps/web/src/
├─ app/                      # routes ONLY (thin): page.tsx imports a feature screen
│  ├─ (auth)/login  (auth)/signup
│  ├─ (app)/dashboard  jobs  jobs/[id]  contacts  campaigns  review  outbox  templates  settings
│  ├─ onboarding/
│  └─ api/[...proxy]/route.ts   # BFF proxy to apps/api
├─ features/<feature>/{components, hooks, api.ts, index.ts}
├─ components/ui/            # shadcn primitives (generated, untouched)
├─ components/common/        # app-level shared pieces (PageHeader, EmptyState, StatusPill…)
├─ lib/  (api client, query client, format, cn)
└─ store/                    # zustand UI slices
```

**Built in Phase 5:**
- Auth through the web app's own route handlers: `/api/auth/[action]` keeps the access and refresh tokens in httpOnly cookies, `/api/v1/[...path]` forwards every other call with a Bearer header. Writes must carry an `x-requested-with` header (CSRF). The browser refreshes one at a time, because the API revokes the whole token family when a refresh token is reused. `proxy.ts` sends signed-out visitors to `/login`.
- Setup wizard: AI (optional) → resume (fills in the details) → details → email account (login check, "continue anyway") → sending rules → more sources (optional). It opens at the first open step and stays there while a step finishes in the background.
- Resume text is read in the browser with pdf.js and sent with the file, so the API needs no PDF parser.
- Screens: Today, Jobs (list + detail with every scoring reason, contacts, drafting), Review (thread tabs, edit, rewrite, approve), Outbox (each thread drawn as a line of steps, with the real next send time inside the sending window), Campaigns, Templates (live preview), Contacts, Settings.
- API changes for the web app: `/dashboard/summary` counts drafts by thread, `/campaigns` returns first-email counts per status (`threads`), the sending window helpers (`inSendingWindow`, `nextSendingTime`) moved to `packages/shared`, skill names are written as people write them ("TypeScript", not "typescript") in emails and reasons, and a job added from pasted text has no posting link.
- Checked in a browser against a local PGlite API with no provider keys: sign up → setup → add a job → add a contact → campaign → draft → review → approve → outbox, on desktop, phone width and dark mode.

**Built in Phase 6:**
- `apps/mobile`: a fresh RN 0.89.1 app (`com.unofficialmohit.jobbuddy`), only infrastructure ideas taken over, no template leftovers. Native modules stay in the app's own `node_modules`; Metro also watches `packages/shared`.
- Data layer: axios client with one refresh at a time (signs out only when the refresh token is refused, not when offline), TanStack Query, the session in MMKV through zustand. Feature hooks match the web app's names.
- Design system in `src/components/ui` built with ui-ux-pro-max from the same brand tokens as the web (light and dark), Figtree, 48dp targets, ripple feedback, labels for screen readers, text scaling capped at 1.6×.
- Screens: setup wizard (the same six steps), Jobs (filters, detail with reasons and contacts, add a job, drafting), Review, email edit, Outbox, thread, Today, Settings (every settings form), Campaigns, Templates, Contacts (add, CSV import), Suppressions. All strings go through i18next.
- The phone cannot read text out of a PDF, so the resume step uploads the file only and the details are typed in.
- Fixed on the way: the "last refresh" summary was read without unwrapping its `result` (web and app).
- Checked on a Samsung S24 (debug build, `adb reverse` to a local PGlite API): sign up, setup, job refresh, jobs list, light and dark mode. Still open: multi-job drafting and filtered links into Outbox/Review; impeccable repolish pass.
- `apps/mobile` is part of `yarn check` (lint with hooks rules, depcruise: shared only, knip, typecheck).

## 9. Mobile app (React Native 0.89, Maalem-based)

### 9.1 What we take from Maalem (local copy)
**Infrastructure and patterns only, no Maalem business code, no Maalem native folders.**

| Take | From Maalem | Change for JobBuddy |
|---|---|---|
| Build config | `babel.config.js` (dotenv + `@/` alias + worklets plugin last), `metro.config.js`, `tsconfig.json`, `.eslintrc`, `.prettierrc`, husky, patch-package | Metro gets monorepo `watchFolders` + `@jobbuddy/*` packages; ESLint 8 → 9 flat config and Prettier 2 → 3 if RN 0.89 presets allow |
| API layer | `src/api/` (axiosInstance, `api()` helper with curl logging, getQueryClient, queryClientProvider, queryTags) | `baseURL` comes from `backend/getBaseUrl()` (debug vs embedded), types from `@jobbuddy/shared` |
| State | `src/app/store.ts` (zustand + immer slices), `helpers/storage` (MMKV v4 + zustand storage) | Slices: `session`, `setup`, `backend`, `ui`. Login token in MMKV (as in Maalem). Server secrets come from `.env` (§3). |
| Theme | `src/theme/` (colors, colorsDark, spacing, typography, timing, `useAppTheme`, `themed`) | Built with **ui-ux-pro-max** (React Native stack) from the shared brand tokens |
| Design-system components | `Screen, Text, Touchable, Button, ButtonChip, TextField, PasswordField, EmailField, Header, Modal, DropDown, SearchBar, Skeleton, NoDataFound, InfiniteFlatList, ListItem, RowItem, GlobalLoader, OfflineHeader, ReadMoreText, CustomFilePicker, DateTimePicker` | Restyled with ui-ux-pro-max, repolished with impeccable, moved to `components/ui` |
| Helpers | `helpers/toast` (sonner-native), `helpers/netinfo`, `context/LoaderContext`, `app/ErrorBoundary`, `navigation/navigationUtilities`, `devtools/Reactotron` | As is, cleaned |
| Hooks | `useKeyboard, usePullToRefresh, useResponsiveLayout, useTabBarInset, useRefetchAnchor` | As is |
| i18n | `i18n/` (i18next + `tx` helper) | English only for now, infra kept so no hard-coded strings |
| Code guide | `README_GUIDE_DESIGN.md` rules (always `<Screen/>`, `<Text/>`, `<Touchable/>`; no hard-coded colors/strings; rhf + zod; split big screens) | Becomes `apps/mobile/CODE_GUIDE.md` |
| Scripts | `clean`, `clean:deep`, `release`, `bundle`, `reverse`, `stack:trace` | Plus `backend:bundle` (esbuild embedded server) |

**Never copied:** `credentials.json`, `github-token.json`, `.env*`, `firebase.json`, `android/` & `ios/` (Maalem bundle ids, signing, Firebase), OTA scripts/`update.json`, Voltra/live activities, maps, location, camera, Apple/Google sign-in, Maalem screens/services/assets/branding.

### 9.2 Libraries (updated only)
Start from Maalem's versions, then bump **each** to the latest release that supports RN 0.89 (`npm view <pkg> version` + changelog check). Drop anything unmaintained.

| Purpose | Library (Maalem version → bump at scaffold) |
|---|---|
| Core | react 19.3.x, react-native **0.89.1**, TypeScript 6.x, @react-native-community/cli 21.x + `@react-native/community-cli-plugin` (now required in devDeps for 0.89) |
| Navigation | @react-navigation/native 7.x, native-stack 7.x, bottom-tabs 7.x, react-native-screens 4.x, safe-area-context 5.x |
| Server state | @tanstack/react-query 5.x |
| Client state | zustand 5.x + immer 11.x, react-native-mmkv 4.x (+ react-native-nitro-modules) |
| Forms | react-hook-form 7.x, @hookform/resolvers, zod 4.x |
| HTTP | axios 1.x |
| UI/animation | react-native-reanimated 4.x + react-native-worklets, gesture-handler 3.x, keyboard-controller 1.x, react-native-svg 15.x, sonner-native (toasts), lottie-react-native (empty states, optional), haptic-feedback |
| Files | @react-native-documents/picker 12.x (resume), @react-native-documents/viewer 4.x (preview), @dr.pogodin/react-native-fs 2.x (copy resume) |
| Background | **react-native-notify-kit** 10.x (already used in Maalem for notifications) as the **foreground service** for sending; fallback: small custom Kotlin module (decided in Phase 0) |
| Device | @react-native-community/netinfo, react-native-splash-view, @zoontek/react-native-navigation-bar, datetimepicker + modal-datetime-picker (sending window) |
| **New** | **nodejs-mobile-react-native** (embedded server), `@jobbuddy/shared` |
| Dev | react-native-dotenv, babel-plugin-module-resolver, reactotron (+ mmkv plugin), jest + @react-native/jest-preset 0.89, husky, patch-package |

### 9.3 Folder structure
```
apps/mobile/src/
├─ app/            AppWrapper.tsx (providers), ErrorBoundary.tsx, store.ts
├─ navigation/     RootNavigator.tsx · AuthStack · SetupStack · MainTabs · types.ts · navigationUtilities.ts
├─ features/
│  ├─ auth/        api.ts · queries.ts · mutations.ts · screens/{LoginScreen,SignupScreen}/{index.tsx, LoginView.tsx} · index.ts
│  ├─ setup/       steps/{StorageStep, AiStep, ResumeStep, ProfileStep, SmtpStep, SendingStep, ApiKeysStep} · SetupWizard.tsx · useSetupStore.ts
│  ├─ jobs/        screens/{JobsScreen, JobDetailScreen} · components/{JobCard, MatchScore, FilterSheet} · api.ts · queries.ts
│  ├─ contacts/    …same shape
│  ├─ campaigns/   …
│  ├─ review/      (approve drafts)
│  ├─ outbox/      (status board, timeline)
│  ├─ dashboard/
│  └─ settings/    (profile, AI, SMTP, sending rules, logs)
├─ backend/        startEmbedded.ts · bridge.ts · getBaseUrl.ts · foregroundService.ts · health.ts
├─ api/            axiosInstance.ts · api.ts · queryClient.ts · queryKeys.ts
├─ components/
│  ├─ ui/          Screen, Text, Touchable, Button, TextField, Chip, ChipInput, Card, Badge, StatusPill, Stepper, Sheet, Skeleton, EmptyState…
│  └─ form/        FormTextField, FormChipInput, FormSelect, FormSwitch (rhf-bound wrappers)
├─ store/          slices/{session, setup, backend, ui}.ts
├─ theme/  hooks/  lib/ (storage, toast, format)  i18n/  constants/  assets/  types/
```
Rules: a feature never imports another feature's internals; screens are `index.tsx` (container) + `View.tsx` (UI); every visible string goes through `tx`; every color/spacing value comes from the theme.

### 9.4 Screens
- **Auth:** Login, Signup.
- **Setup wizard** (§4), shown when no user/config exists. One step = one component, with shared `Stepper` + progress.
- **Tabs:** **Jobs · Review · Outbox · Dashboard · Settings**.

### 9.5 Design process (ui-ux-pro-max → impeccable)
1. **Design with ui-ux-pro-max** (React Native stack): generate the app design system from the shared brand tokens (`packages/shared/src/design-tokens.ts`), then write it into `theme/`.
2. Build `components/ui` first with ui-ux-pro-max's UX rules (touch targets, states, accessibility), then **repolish each component with impeccable** (`/impeccable critique`, then `audit`) before using it in screens.
3. After each feature's screens: `/impeccable polish`, then manual checks for dark mode, small screens and font scaling.

---

## 10. Environment files

`apps/api/.env.example`
```
PORT=4000
DATABASE_URL=pglite:./.data/jobbuddy-dev  # dev (local, zero install) · hosted/prod: Supabase session-pooler URI
JWT_SECRET=change-me
ENCRYPTION_KEY=32-byte-base64              # openssl rand -base64 32 · encrypts App Passwords/API keys · never change without re-encrypting
WEB_ORIGIN=http://localhost:3000
PUBLIC_BASE_URL=                           # only for open tracking (hosted)
SYSTEM_SMTP_HOST= SYSTEM_SMTP_USER= SYSTEM_SMTP_PASS=   # password reset emails (optional)
SCHEDULER_ENABLED=true
```
`apps/web/.env.example` → `API_URL=http://localhost:4000`
`apps/mobile/.env.example`
```
LIVE_API_URL=http://localhost:4000    # debug + release:live (hosted API later, https)
LOCAL_API_URL=http://127.0.0.1:4000   # release:local / android:local (embedded Node.js)
# Only used in local mode (embedded server). Keep them identical across builds.
DATABASE_URL=postgresql://postgres.<ref>:<pw>@aws-0-ap-south-1.pooler.supabase.com:5432/postgres   # release:local → your Supabase
ENCRYPTION_KEY=32-byte-base64         # openssl rand -base64 32 · encrypts App Passwords/API keys
JWT_SECRET=long-random-string         # openssl rand -base64 48
```

---

## 11. Phases and checkpoints

| Phase | Work | Done when |
|---|---|---|
| **0. Spike (must pass first)** ✅ | Fresh RN 0.89 app + nodejs-mobile-react-native 18.20.4 → **Android release build** running Express 5 + PGlite + nodemailer + imapflow on 127.0.0.1, plus a foreground service | Health check, DB write/read, and a test email all work in a release APK on a real phone. **If it fails:** fork nodejs-mobile-react-native and fix it for the New Architecture, or fall back to the "hosted backend only" design. |
| 1. Foundation ✅ | Monorepo, `config`, `shared`, `db` (schema + migrations, pg for Supabase + pglite for dev), `api` auth + profile + settings + encryption · confirm `pg` → Supabase (TLS, session pooler) from the phone's embedded Node 18 | Sign up / log in via API tests on both DB drivers |
| 2. Jobs ✅ | Source adapters, dedupe, scheduler, matching + reasons | `POST /jobs/refresh` returns scored jobs for a sample profile |
| 3. Contacts ✅ (live check pending) | Discovery waterfall + manual / CSV | Contacts found for a test set of companies |
| 4. Email engine ✅ (live check pending) | Templates, AI layer, drafts, review, sending engine, locks, IMAP tracking, follow-ups, suppression | End-to-end: 3 test emails sent to your own inboxes, reply detected, follow-up cancelled |
| 5. Web ✅ | All pages + onboarding wizard | Full flow in browser |
| 6. Mobile (debug) ✅ | **6a.** `npx @react-native-community/cli init JobBuddy --version 0.89.1` inside `apps/mobile` (fresh native folders) · **6b.** bring over Maalem infra per §9.1, delete everything Maalem-specific · **6c.** bump libraries per §9.2 · **6d.** ui-ux-pro-max → theme + `components/ui`, then impeccable repolish · **6e.** features one by one against the laptop API | App builds on emulator with no Maalem leftovers (`grep -ri maalem` empty); full flow works |
| 7. Mobile (release) ✅ | Embedded backend bundle (esbuild node18), boot handshake (secrets from `.env` via bridge), foreground service · ~~backup export/import~~ dropped: the data lives in the user's own Supabase, which they can open, query and export from its dashboard | Full flow on a phone with the laptop off |
| 8. Hardening ✅ | Unit tests (core), API tests, error/log screen, docs, hosted deploy guide ([docs/DEPLOY.md](docs/DEPLOY.md)) | README lets a fresh machine run everything |

**All phases are complete after Phase 8.** There is no Phase 9; later work (fixes from manual testing, new sources or finders, an iOS build) is handled as small follow-ups.

**End of every phase: clean-up pass.** Run `yarn check` (lint, format, typecheck, tests, `dependency-cruiser` for cycles and cross-feature imports, `knip` for unused files and exports), check file sizes against §2.1, and move anything misplaced. Nothing goes to the next phase with warnings.

---

## 12. Reused open-source code (and licenses)

We reuse **code**, not only ideas, from several open-source projects. **It becomes one common JobBuddy codebase:**
- **Project names appear in exactly one place: `THIRD_PARTY_NOTICES.md`.** Not in code, comments, identifiers, folder names, commit messages, or this plan.
- No per-file source headers and no `third_party/` folders. Ported code is rewritten to our structure, naming and style, and placed in the normal feature modules.
- `THIRD_PARTY_NOTICES.md` holds, per project: link, license, copyright line, what we reuse, where it goes and in which phase. That file is what the MIT, Apache-2.0 and AGPL licenses require.

**JobBuddy's license: AGPL-3.0-only.** One reused project is AGPL-3.0-only, so the whole project uses it. MIT and Apache-2.0 code can go into an AGPL project as long as their notices are kept (in `THIRD_PARTY_NOTICES.md`). Apache-licensed logic is reimplemented in our own modules, not copied file by file, so no per-file change notices are needed.

One project's license adds a "no selling" clause (Commons Clause). AGPL forbids extra restrictions, and the repo is public, so that project is **ideas only**: we write our own implementation. The notices file marks which one.

**Port order** (each in the phase that needs it): Phase 2: job sources, dedupe, matching, triage. Phase 3: contact discovery. Phase 4: email flow, resume structure, AI prompts.

---

## 13. Things you missed (now included)
1. **Skills / tech stack** field. Matching depends on it more than on designations.
2. Phone, LinkedIn, GitHub and portfolio links for the email signature.
3. **IMAP** reply and bounce tracking (SMTP alone can only send).
4. Follow-ups that **stop automatically on reply**.
5. Daily cap, sending window, random delay, timezone.
6. Opt-out line + **suppression list**; never emailing the same person or company twice.
7. **Test buttons** for the AI key and SMTP before saving.
8. Web cannot reach the phone's server, so you need Supabase + a hosted API to share data.
9. **Lock** so phone and server never both send the same email.
10. Android foreground service + battery optimization; iOS background limits.
11. ~~Backup/export for local mode~~: dropped; the Supabase dashboard is the backup and export tool.
12. Forgot password, change password, delete account.
13. Job freshness / archive, source on/off toggles, "add job by link".
14. Privacy note: with AI on, resume text and job descriptions are sent to the AI provider.
15. No LinkedIn/Indeed/Naukri scraping; no SMTP probing.
16. Error log screen and CSV export.

---

## 14. Supabase vs MongoDB Atlas

| | **Supabase (Postgres)** ✅ | MongoDB Atlas |
|---|---|---|
| Fits this data | Strong. Users → jobs → contacts → emails → events are relational, with joins and unique constraints for dedupe. | Works, but joins and uniqueness across collections are clumsier |
| Same DB in dev | **Yes.** PGlite (Postgres in WASM) for debug, Supabase for release, one Drizzle schema | No real embedded equivalent; would need a second schema (SQLite) |
| Free tier | 500 MB DB, 1 GB file storage; free projects pause after about a week of no activity (one click to resume) | 512 MB (M0), no pausing |
| Extras | Dashboard, SQL editor, backups (paid), storage for resumes | Atlas Search |

**Pick Supabase.** Use it only as a Postgres database (connection string). We do not use Supabase Auth or its SDK, so the backend stays portable to any Postgres.

---

## 15. Prerequisites on your Mac
- Node.js 22 or 24 LTS, Yarn 4 (via `corepack enable`), Git
- Android Studio (SDK + emulator), JDK 17, a real Android phone for the Phase 0 release test
- Xcode (only if building iOS)
- A Supabase project (free), if you want Cloud mode or the web app
- Gmail with 2-Step Verification on → App Password

## 16. Versions (checked 19 Dec 2026, re-check with `npm view <pkg> version` at scaffold time)
React Native **0.89.1** (Maalem is on 0.89.0) · React Navigation **7** · Zustand **5** · TanStack Query **5** · zod **4** · Next.js **16.5.x** · Express **5.x** · nodejs-mobile-react-native **18.20.4** (bundled Node 18.20.4) · Node on laptop **22/24 LTS** · NestJS 12.1 (**not used**: needs Node ≥ 20.19)
