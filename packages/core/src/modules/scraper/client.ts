import { z } from 'zod';
import { createHttp, type FetchLike, type Http } from '@core/modules/jobs/http';

/**
 * Client for the optional scraper worker (a small HTTP service next to the server). Everything here is
 * best-effort: callers treat a failure as "no results from the worker", never as a failed request.
 */

const SCRAPER_JOBS_TIMEOUT_MS = 120_000;
const SCRAPER_EMAILS_TIMEOUT_MS = 90_000;
const HEALTH_TIMEOUT_MS = 3_000;
const HEALTH_TTL_MS = 30_000;

const nullable = <T extends z.ZodType>(t: T) => t.nullish().transform(v => v ?? null);

const workerJob = z.object({
  externalId: z.union([z.string(), z.number()]).transform(String),
  title: z.string(),
  company: z.string(),
  companyDomain: nullable(z.string()),
  location: nullable(z.string()),
  remote: nullable(z.boolean()),
  url: z.string(),
  description: nullable(z.string()),
  postedAt: nullable(z.string()),
  salary: nullable(z.string()),
});

/** A job the worker could not read fully (no title, no company) is left out; it must not cost the other jobs. */
const workerJobs = z.array(z.unknown()).transform(list =>
  list.flatMap(j => {
    const job = workerJob.safeParse(j);
    return job.success ? [job.data] : [];
  }),
);

const jobsResponse = z.object({
  results: z.array(
    z.object({
      source: z.string(),
      jobs: workerJobs.default([]),
      error: nullable(z.string()),
      durationMs: nullable(z.number()),
    }),
  ),
});
type WorkerJobsResult = z.output<typeof jobsResponse>['results'][number];
export type WorkerJob = z.output<typeof workerJob>;

const parseResponse = z.object({ jobs: workerJobs, next: nullable(z.string()) });

const workerEmail = z.object({
  email: z.string(),
  name: nullable(z.string()),
  role: nullable(z.string()),
  confidence: z.enum(['high', 'medium', 'low']).catch('low'),
  foundOn: nullable(z.string()),
  /** 'smtp-verified' = a guessed address the mail server accepted, 'search' = published outside the company's site (web search, a map listing, a hiring post, an app page ...), 'commoncrawl' = seen in an archived copy of the site; older workers send nothing (scraped) */
  method: z.enum(['scraped', 'smtp-verified', 'search', 'commoncrawl']).catch('scraped'),
  verified: z.boolean().catch(false),
  /** the address's domain can receive mail: 'ok' (MX or A/AAAA), 'unknown' (DNS did not answer); older workers send nothing */
  mx: z.enum(['ok', 'none', 'unknown']).catch('unknown'),
  /** 0-100 from the worker's evidence (sources, name, pattern, MX, SMTP, flags); absent from older workers */
  score: z
    .number()
    .min(0)
    .max(100)
    .nullish()
    .transform(v => v ?? null),
  /** role, free-mail, disposable, gibberish */
  flags: z.array(z.string()).catch([]),
});
type WorkerEmail = z.output<typeof workerEmail>;

const emailsResponse = z.object({
  emails: z.array(workerEmail).default([]),
  pagesVisited: nullable(z.number()),
  error: nullable(z.string()),
  /** official site the worker looked up (only when the request had no domain) */
  website: nullable(z.string()).optional(),
  /** the company's learned address format, e.g. { template: '{first}.{last}', probability: 0.8 } */
  pattern: z
    .object({ template: z.string(), probability: z.number(), observed: z.number().default(0) })
    .nullish()
    .transform(v => v ?? null),
});

const healthResponse = z.object({
  ok: z.boolean(),
  version: z.string().optional(),
  startedAt: z.string().optional(),
  python: z.string().optional(),
  /** true once Scrapy runs in the worker; null while it starts, false where it cannot (older workers send nothing) */
  scrapy: z.boolean().nullish(),
  scrapyVersion: z.string().optional(),
});

const logsResponse = z.object({
  lines: z.array(
    z.object({
      seq: z.number().int(),
      at: z.string(),
      level: z.enum(['info', 'warn', 'error']).catch('info'),
      message: z.string(),
    }),
  ),
  nextAfter: z.number().int().default(0),
  reset: z.boolean().default(false),
});
export type WorkerLogs = z.output<typeof logsResponse>;

/** What the worker says about itself (fresh, never cached). */
export type WorkerInfo = { startedAt?: string; python?: string; version?: string; scrapyVersion?: string };

type JobsSearchRequest = {
  sources: string[];
  keywords: string[];
  location: string | null;
  remote: boolean;
  limit: number;
  careerPages: string[];
  /** the profile's country (ISO code): regional sites pick their national domain from it */
  country?: string;
  /** the sources to read only remote jobs from: they do not cover the profile's country */
  remoteOnly?: string[];
  /** read the career pages even where robots.txt asks not to */
  ignoreRobots?: boolean;
};

export type ScraperConfig = { url: string; token?: string; searxngUrl?: string; githubToken?: string };

export type ScraperClient = {
  /** true when the worker answered /v1/health recently (cached for 30 s) */
  healthy: () => Promise<boolean>;
  /** true when the worker answered and Scrapy runs in it (same 30 s cache) */
  usesScrapy: () => Promise<boolean>;
  /** asks /v1/health now (no cache); throws when the worker does not answer */
  info: () => Promise<WorkerInfo>;
  /** log lines after the cursor (needs the token); throws when the worker does not answer */
  logs: (after: number) => Promise<WorkerLogs>;
  /** forgets the worker's log lines; throws when it does not answer (or is too old to do that) */
  clearLogs: () => Promise<{ nextAfter: number }>;
  searchJobs: (req: JobsSearchRequest) => Promise<WorkerJobsResult[]>;
  /** the jobs on a career page the caller has already opened, or its link to the page that lists them */
  parsePage: (req: {
    url: string;
    html: string;
    keywords: string[];
  }) => Promise<{ jobs: WorkerJob[]; next: string | null }>;
  scrapeEmails: (req: {
    company: string;
    /** null: the worker looks the company's website up (and returns it as `website`) */
    domain: string | null;
    pages?: string[];
    maxPages?: number;
    /** known people at the company, used to guess name-based addresses */
    names?: string[];
  }) => Promise<{
    emails: WorkerEmail[];
    error: string | null;
    website: string | null;
    pattern: { template: string; probability: number; observed: number } | null;
  }>;
};

export function createScraperClient(
  config: ScraperConfig,
  deps: { fetch?: FetchLike; now?: () => number; http?: Http } = {},
): ScraperClient {
  const http = deps.http ?? createHttp({ fetch: deps.fetch, retries: 0, userAgent: 'JobBuddy/0.1' });
  const now = deps.now ?? Date.now;
  const base = config.url.replace(/\/+$/, '');
  const headers: Record<string, string> = config.token ? { 'x-scraper-token': config.token } : {};
  let health: { at: number; ok: boolean; scrapy: boolean } | null = null;

  const checkHealth = async () => {
    if (health && now() - health.at < HEALTH_TTL_MS) return health;
    const body = await http
      .json(`${base}/v1/health`, { timeoutMs: HEALTH_TIMEOUT_MS })
      .then(b => healthResponse.safeParse(b).data)
      .catch(() => undefined);
    const ok = body?.ok === true;
    health = { at: now(), ok, scrapy: ok && body.scrapy === true };
    return health;
  };

  return {
    healthy: async () => (await checkHealth()).ok,

    usesScrapy: async () => (await checkHealth()).scrapy,

    async info() {
      const body = await http.json(`${base}/v1/health`, { timeoutMs: HEALTH_TIMEOUT_MS });
      const parsed = healthResponse.safeParse(body);
      if (!parsed.success || !parsed.data.ok) throw new Error('The worker answered, but not as a healthy worker.');
      const { startedAt, python, version, scrapyVersion } = parsed.data;
      return { startedAt, python, version, scrapyVersion };
    },

    async logs(after) {
      const body = await http.json(`${base}/v1/logs?after=${Math.max(0, Math.floor(after))}`, {
        headers,
        timeoutMs: HEALTH_TIMEOUT_MS,
      });
      return logsResponse.parse(body);
    },

    async clearLogs() {
      const body = await http.json(`${base}/v1/logs`, { method: 'DELETE', headers, timeoutMs: HEALTH_TIMEOUT_MS });
      return z.object({ nextAfter: z.number().int() }).parse(body);
    },

    async searchJobs(req) {
      const body = await http.postJson(`${base}/v1/jobs/search`, req, { headers, timeoutMs: SCRAPER_JOBS_TIMEOUT_MS });
      return jobsResponse.parse(body).results;
    },

    async parsePage(req) {
      return parseResponse.parse(await http.postJson(`${base}/v1/jobs/parse`, req, { headers }));
    },

    async scrapeEmails(req) {
      const body = await http.postJson(
        `${base}/v1/emails/scrape`,
        {
          ...req,
          ...(config.searxngUrl ? { searxngUrl: config.searxngUrl } : {}),
          ...(config.githubToken ? { githubToken: config.githubToken } : {}),
        },
        {
          headers,
          timeoutMs: SCRAPER_EMAILS_TIMEOUT_MS,
        },
      );
      const { emails, error, website, pattern } = emailsResponse.parse(body);
      return { emails, error, website: website ?? null, pattern };
    },
  };
}
