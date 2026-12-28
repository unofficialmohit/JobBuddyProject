import { salaryFrom } from '@core/modules/jobs/infer';
import { compact, makeJob, parseRssItems } from '@core/modules/jobs/sources/common';
import { ADZUNA_CURRENCY, hasJobsFor, remoteOnly } from '@core/modules/jobs/sources/countries';
import { htmlToText } from '@core/modules/jobs/text';
import type { JobSourceAdapter } from '@core/modules/jobs/types';
import { countriesIn } from '@core/modules/matching/location';

/* Public job feeds that need no key. Remote-first boards: every job is remote unless it says otherwise. */

const always = () => true;

/* ---------------- Remotive ---------------- */

type RemotiveJob = {
  id: number;
  url: string;
  title: string;
  company_name: string;
  candidate_required_location?: string;
  salary?: string;
  publication_date?: string;
  description?: string;
};

export const remotive: JobSourceAdapter = {
  name: 'remotive',
  enabled: always,
  async fetchJobs(ctx) {
    const data = await ctx.http.json<{ jobs?: RemotiveJob[] }>(
      'https://remotive.com/api/remote-jobs?category=software-dev&limit=300',
    );
    return compact(
      (data.jobs ?? [])
        .filter(j => ctx.relevant(j.title ?? ''))
        .map(j => {
          const description = htmlToText(j.description);
          return makeJob({
            source: 'remotive',
            externalId: j.id,
            company: j.company_name,
            title: j.title,
            location: j.candidate_required_location || 'Worldwide',
            declaredMode: 'remote',
            description: j.salary ? `Salary: ${j.salary}\n\n${description}` : description,
            url: j.url,
            postedAt: j.publication_date,
          });
        }),
    );
  },
};

/* ---------------- RemoteOK ---------------- */

type RemoteOkJob = {
  id?: string | number;
  position?: string;
  company?: string;
  location?: string;
  description?: string;
  url?: string;
  epoch?: number;
  date?: string;
  salary_min?: number;
  salary_max?: number;
};

export const remoteok: JobSourceAdapter = {
  name: 'remoteok',
  enabled: always,
  async fetchJobs(ctx) {
    const data = await ctx.http.json<RemoteOkJob[]>('https://remoteok.com/api');
    return compact(
      data
        .filter(j => j.position && ctx.relevant(j.position)) // item 0 is the API notice, it has no position
        .map(j =>
          makeJob({
            source: 'remoteok',
            externalId: j.id,
            company: j.company,
            title: j.position,
            location: j.location || 'Worldwide',
            declaredMode: 'remote',
            description: htmlToText(j.description),
            url: j.url,
            postedAt: j.epoch ?? j.date,
            salary: salaryFrom(j.salary_min, j.salary_max, 'USD', 'year'),
          }),
        ),
    );
  },
};

/* ---------------- Jobicy ---------------- */

type JobicyJob = {
  id: number;
  url: string;
  jobTitle: string;
  companyName: string;
  jobGeo?: string;
  pubDate?: string;
  jobDescription?: string;
  annualSalaryMin?: number;
  annualSalaryMax?: number;
  salaryCurrency?: string;
  salaryPeriod?: string;
};

export const jobicy: JobSourceAdapter = {
  name: 'jobicy',
  enabled: always,
  async fetchJobs(ctx) {
    const data = await ctx.http.json<{ jobs?: JobicyJob[] }>(
      'https://jobicy.com/api/v2/remote-jobs?count=50&industry=engineering',
    );
    return compact(
      (data.jobs ?? [])
        .filter(j => ctx.relevant(j.jobTitle ?? ''))
        .map(j =>
          makeJob({
            source: 'jobicy',
            externalId: j.id,
            company: j.companyName,
            title: j.jobTitle,
            location: j.jobGeo || 'Anywhere',
            declaredMode: 'remote',
            description: htmlToText(j.jobDescription),
            url: j.url,
            postedAt: j.pubDate,
            salary: salaryFrom(j.annualSalaryMin, j.annualSalaryMax, j.salaryCurrency, j.salaryPeriod ?? 'year'),
          }),
        ),
    );
  },
};

/* ---------------- Himalayas ---------------- */

type HimalayasJob = {
  guid?: string;
  title: string;
  companyName: string;
  locationRestrictions?: string[];
  applicationLink?: string;
  pubDate?: number | string;
  description?: string;
  minSalary?: number | null;
  maxSalary?: number | null;
  currency?: string | null;
  salaryCurrency?: string | null;
  salaryPeriod?: string | null;
};

export const himalayas: JobSourceAdapter = {
  name: 'himalayas',
  enabled: always,
  async fetchJobs(ctx) {
    const pages = await Promise.all(
      [0, 50].map(offset =>
        ctx.http.json<{ jobs?: HimalayasJob[] }>(`https://himalayas.app/jobs/api?limit=50&offset=${offset}`),
      ),
    );
    return compact(
      pages
        .flatMap(p => p.jobs ?? [])
        .filter(j => ctx.relevant(j.title ?? ''))
        .map(j =>
          makeJob({
            source: 'himalayas',
            externalId: j.guid,
            company: j.companyName,
            title: j.title,
            // no restrictions means hiring anywhere
            location: j.locationRestrictions?.length ? j.locationRestrictions.join(', ') : 'Worldwide',
            declaredMode: 'remote',
            description: htmlToText(j.description),
            url: j.applicationLink || j.guid,
            postedAt: j.pubDate,
            salary: salaryFrom(
              j.minSalary,
              j.maxSalary,
              j.salaryCurrency ?? j.currency ?? 'USD',
              j.salaryPeriod ?? 'year',
            ),
          }),
        ),
    );
  },
};

/* ---------------- Arbeitnow ---------------- */

type ArbeitnowJob = {
  slug: string;
  company_name: string;
  title: string;
  description?: string;
  remote?: boolean;
  url: string;
  location?: string;
  created_at?: number;
};

export const arbeitnow: JobSourceAdapter = {
  name: 'arbeitnow',
  enabled: always,
  async fetchJobs(ctx) {
    const pages = await Promise.all(
      [1, 2].map(page =>
        ctx.http.json<{ data?: ArbeitnowJob[] }>(`https://www.arbeitnow.com/api/job-board-api?page=${page}`),
      ),
    );
    return compact(
      pages
        .flatMap(p => p.data ?? [])
        .filter(j => ctx.relevant(j.title ?? ''))
        .map(j =>
          makeJob({
            source: 'arbeitnow',
            externalId: j.slug,
            company: j.company_name,
            title: j.title,
            // a German board: city names alone ("Fellbach") don't say which country
            location: j.location && countriesIn(j.location).size === 0 ? `${j.location}, Germany` : j.location,
            declaredMode: j.remote ? 'remote' : null,
            description: htmlToText(j.description),
            url: j.url,
            postedAt: j.created_at,
          }),
        ),
    );
  },
};

/* ---------------- We Work Remotely (RSS) ---------------- */

const WWR_FEEDS = [
  'remote-full-stack-programming-jobs',
  'remote-front-end-programming-jobs',
  'remote-back-end-programming-jobs',
  'remote-devops-sysadmin-jobs',
];

export const weworkremotely: JobSourceAdapter = {
  name: 'weworkremotely',
  enabled: always,
  async fetchJobs(ctx) {
    const feeds = await Promise.allSettled(
      WWR_FEEDS.map(f => ctx.http.text(`https://weworkremotely.com/categories/${f}.rss`)),
    );
    const items = feeds.flatMap(f => (f.status === 'fulfilled' ? parseRssItems(f.value) : []));
    return compact(
      items.map(item => {
        // titles look like "Company: Role"
        const [company, ...rest] = (item.title ?? '').split(': ');
        const title = rest.join(': ');
        if (!title || !ctx.relevant(title)) return null;
        return makeJob({
          source: 'weworkremotely',
          externalId: item.guid || item.link,
          company,
          title,
          location: item.region || 'Anywhere in the World',
          declaredMode: 'remote',
          description: htmlToText(item.description),
          url: item.link,
          postedAt: item.pubdate,
        });
      }),
    );
  },
};

/* ---------------- Hacker News "Who is hiring" ---------------- */

type HnItem = {
  id: number;
  title?: string;
  text?: string | null;
  created_at?: string;
  children?: HnItem[];
  deleted?: boolean;
  dead?: boolean;
};

const ROLE_WORDS =
  /\b(engineer|developer|programmer|architect|devops|sre|designer|scientist|analyst|lead|manager|intern|cto|full[- ]?stack|front[- ]?end|back[- ]?end|mobile|ios|android)\b/i;
const URL_RE = /https?:\/\/[^\s|)]+/g;

/** First line "Company | Role | Location | REMOTE | $150k" → parts. Field order varies, so roles and places are picked by content. */
export function parseHnHeader(text: string): { company: string; title: string; location: string | null } | null {
  const head = text.split('\n')[0]!.replace(URL_RE, ' ').trim();
  const parts = head
    .split('|')
    .map(p => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (parts.length < 2) return null;
  const company = parts[0]!.replace(/\(.*?\)/g, '').trim();
  const rest = parts.slice(1);
  const title = rest.filter(p => ROLE_WORDS.test(p)).join(', ');
  const location =
    rest.find(p => !ROLE_WORDS.test(p) && !/[$€£₹]|\d+k\b|full[- ]?time|part[- ]?time|contract|visa/i.test(p)) ?? null;
  return company && title ? { company, title: title.slice(0, 200), location } : null;
}

export const hackernews: JobSourceAdapter = {
  name: 'hackernews',
  enabled: always,
  async fetchJobs(ctx) {
    const search = await ctx.http.json<{ hits?: { objectID: string; title?: string }[] }>(
      'https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&query=who%20is%20hiring&hitsPerPage=5',
    );
    const thread = search.hits?.find(h => /ask\s+hn[:\s]+who\s+is\s+hiring/i.test(h.title ?? ''));
    if (!thread) return [];
    const data = await ctx.http.json<HnItem>(`https://hn.algolia.com/api/v1/items/${thread.objectID}`);
    return compact(
      (data.children ?? []).map(c => {
        if (c.deleted || c.dead || !c.text) return null;
        const text = htmlToText(c.text);
        const head = parseHnHeader(text);
        if (!head || !ctx.relevant(head.title)) return null;
        const link = /https?:\/\/[^\s<>"]+/.exec(c.text.replace(/&#x2F;/g, '/'))?.[0]?.replace(/[.,;!?)]+$/, '');
        return makeJob({
          source: 'hackernews',
          externalId: c.id,
          company: head.company,
          title: head.title,
          location: head.location,
          description: text,
          url: link ?? `https://news.ycombinator.com/item?id=${c.id}`,
          postedAt: c.created_at,
        });
      }),
    );
  },
};

/* ---------------- Adzuna (needs app id + key) ---------------- */

/** Where a user whose country has no Adzuna site gets remote jobs from: its largest site. */
const ADZUNA_REMOTE_COUNTRY = 'us';

type AdzunaJob = {
  id: string;
  title: string;
  description?: string;
  redirect_url: string;
  created?: string;
  company?: { display_name?: string };
  location?: { display_name?: string };
  salary_min?: number;
  salary_max?: number;
  salary_is_predicted?: string | number;
};

/** The redirect URL carries a per-request token; /jobs/details/{id} on the same host is stable. */
const adzunaUrl = (redirect: string, id: string) => {
  try {
    const u = new URL(redirect);
    return /(^|\.)adzuna\.[a-z.]+$/.test(u.hostname)
      ? `https://${u.hostname}/jobs/details/${encodeURIComponent(id)}`
      : redirect;
  } catch {
    return null;
  }
};

export const adzuna: JobSourceAdapter = {
  name: 'adzuna',
  enabled: ctx => !!(ctx.keys.adzuna?.appId && ctx.keys.adzuna.appKey) && hasJobsFor('adzuna', ctx),
  async fetchJobs(ctx) {
    const { appId = '', appKey = '' } = ctx.keys.adzuna ?? {};
    const remote = remoteOnly('adzuna', ctx);
    const country = remote ? ADZUNA_REMOTE_COUNTRY : ctx.query.country.toLowerCase();
    const out = [];
    for (const title of ctx.query.designations.slice(0, 3)) {
      const what = remote ? `${title} remote` : title;
      for (const page of [1, 2]) {
        const params = new URLSearchParams({
          app_id: appId,
          app_key: appKey,
          results_per_page: '50',
          what,
          max_days_old: '30',
          sort_by: 'date',
          'content-type': 'application/json',
        });
        const data = await ctx.http.json<{ results?: AdzunaJob[] }>(
          `https://api.adzuna.com/v1/api/jobs/${country}/search/${page}?${params.toString()}`,
        );
        const results = data.results ?? [];
        for (const j of results) {
          if (!ctx.relevant(j.title ?? '')) continue;
          const predicted = String(j.salary_is_predicted ?? '0') === '1';
          out.push(
            makeJob({
              source: 'adzuna',
              externalId: j.id,
              company: j.company?.display_name,
              title: htmlToText(j.title),
              location: j.location?.display_name,
              description: htmlToText(j.description),
              url: adzunaUrl(j.redirect_url, j.id),
              postedAt: j.created,
              salary: predicted ? null : salaryFrom(j.salary_min, j.salary_max, ADZUNA_CURRENCY[country], 'year'),
            }),
          );
        }
        if (results.length < 50) break;
      }
    }
    return compact(out);
  },
};
