# Hosting JobBuddy

You only need this to share one account between the web app and a phone, or to run JobBuddy on a server.
The Android app does not need it: by default it runs its own server inside the phone.

## What runs where

| Part | Where | Notes |
|---|---|---|
| Database | Supabase (or any Postgres 15+) | Use the **Session pooler** connection string |
| API | Any Node 22 host (a VPS, Render, Railway, Fly.io…) | `apps/api`, one process, long-running (it has schedulers) |
| Scraper worker (optional) | Same host as the API | Python 3.10+, listens on `127.0.0.1` only |
| Web app | Vercel or any Node host | `apps/web`, needs `API_URL` pointing at the API |

The API must be a long-running process, not a serverless function: it refreshes jobs every 6 hours, sends approved emails every 30 seconds and checks inboxes every 10 minutes.

## 1. Database

1. Create a Supabase project. Open **Connect** and copy the **Session pooler** URL.
2. URL-encode special characters in the password (`@` → `%40`, `#` → `%23`).
3. On your machine, put it in `apps/api/.env.production` as `DATABASE_URL`, then apply the migrations:

```bash
yarn db:migrate:prod
```

Run this again after every update that adds a migration (`packages/db/migrations`).

## 2. API

```bash
corepack enable
yarn install --immutable
cp apps/api/.env.example apps/api/.env     # then fill it in (below)
yarn workspace @jobbuddy/api start
```

The API runs from TypeScript directly (no build step) and reads `apps/api/.env`. Set at least these (see the table in the README for the rest):

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | The Session pooler URL |
| `JWT_SECRET` | `openssl rand -base64 48` |
| `ENCRYPTION_KEY` | `openssl rand -base64 32`. **Never change it:** saved passwords and keys can only be read with the key that encrypted them. Use the same key as the phone app if both share the database. |
| `WEB_ORIGIN` | The web app's URL, e.g. `https://jobbuddy.example.com` |
| `SYSTEM_LOGS` | `off` on a server shared by several people (logs are not per user) |
| `PORT` | Whatever the host gives you (default `4000`) |

Check it: `curl https://api.example.com/health`.

Put the API behind HTTPS (most hosts do this for you; on a VPS use Caddy or nginx with Let's Encrypt).

## 3. Scraper worker (optional)

On the same host:

```bash
pip install -r apps/scraper/requirements.txt
SCRAPER_TOKEN=<random string> yarn workspace @jobbuddy/scraper start
```

Then give the API `SCRAPER_URL=http://127.0.0.1:4100` and the same `SCRAPER_TOKEN`. Never expose port 4100 publicly.
Run both under a process manager (systemd, pm2 or the host's own) so they restart after a crash or reboot.

## 4. Web app

```bash
yarn workspace @jobbuddy/web build
API_URL=https://api.example.com yarn workspace @jobbuddy/web start   # port 3000
```

On Vercel: set the root directory to `apps/web` and add `API_URL` as an environment variable.
The browser never calls the API directly; the web app's server routes forward each request with the tokens kept in httpOnly cookies.

## 5. Android app against the hosted API

Build in **live** mode so the app talks to your server instead of running its own:

```bash
# apps/mobile/.env
LIVE_API_URL=https://api.example.com
```

```bash
yarn workspace @jobbuddy/mobile release:live
```

Or keep the default **local** mode and point the phone's built-in server at the same Supabase database (same `DATABASE_URL`, `JWT_SECRET` and `ENCRYPTION_KEY`). Accounts then work on the phone, the web app and the server alike.

## Updating

```bash
git pull
yarn install --immutable
yarn db:migrate:prod
yarn build
```

Then restart the API, the worker and the web app.

## Safety checklist

- `.env` files stay out of git (they are git-ignored).
- Use a Gmail **App Password** for SMTP/IMAP, never the account password.
- Keep `ENCRYPTION_KEY` backed up somewhere safe; losing it means re-entering every saved password and key.
- `SYSTEM_LOGS=off` on any server more than one person uses.
