import type { JobSource } from '@jobbuddy/shared';
import { salaryFrom } from '@core/modules/jobs/infer';
import { compact, makeJob } from '@core/modules/jobs/sources/common';
import { htmlToText } from '@core/modules/jobs/text';
import type { JobSourceAdapter, NormalizedJob, SourceContext } from '@core/modules/jobs/types';

/* Regional job sites: each runs only for users in its countries (the profile's country). */

const LATIN_AMERICA = [
  'ar',
  'bo',
  'br',
  'cl',
  'co',
  'cr',
  'do',
  'ec',
  'gt',
  'hn',
  'mx',
  'ni',
  'pa',
  'pe',
  'pr',
  'py',
  'sv',
  'uy',
  've',
];

/** The countries each regional source serves, by ISO code. The worker sources are read by apps/scraper. */
export const SOURCE_COUNTRIES: Partial<Record<JobSource, readonly string[]>> = {
  getonbrd: LATIN_AMERICA,
  mycareersfuture: ['sg'],
  builtin: ['us'],
  jobbank: ['ca'],
  jobberman: ['ng', 'gh'],
  brightermonday: ['ke', 'ug', 'tz'],
};

export const servesCountry = (source: JobSource, ctx: Pick<SourceContext, 'query'>): boolean =>
  SOURCE_COUNTRIES[source]?.includes(ctx.query.country.toLowerCase()) ?? true;

/** Search terms: the user's first designations (each one is a request). */
const searches = (ctx: SourceContext, max = 2) => ctx.query.designations.slice(0, max);

/* ---------------- Get on Board (Latin America) ---------------- */

type GetOnBoardJob = {
  id: string;
  links?: { public_url?: string };
  attributes?: {
    title?: string;
    description?: string;
    functions?: string;
    desirable?: string;
    benefits?: string;
    remote?: boolean;
    remote_modality?: string;
    countries?: string[];
    min_salary?: number | null;
    max_salary?: number | null;
    published_at?: number;
    company?: { data?: { attributes?: { name?: string; web?: string } } };
  };
};

const GETONBOARD_MODES: Record<string, string> = {
  fully_remote: 'remote',
  remote_local: 'remote',
  hybrid: 'hybrid',
  no_remote: 'onsite',
};

function mapGetOnBoard(j: GetOnBoardJob): NormalizedJob | null {
  const a = j.attributes ?? {};
  return makeJob({
    source: 'getonbrd',
    externalId: j.id,
    company: a.company?.data?.attributes?.name,
    title: a.title,
    location: (a.countries ?? []).join('; '),
    declaredMode: GETONBOARD_MODES[a.remote_modality ?? ''] ?? (a.remote ? 'remote' : null),
    description: [a.description, a.functions, a.desirable, a.benefits].map(htmlToText).filter(Boolean).join('\n\n'),
    url: j.links?.public_url ?? `https://www.getonbrd.com/jobs/${j.id}`,
    postedAt: a.published_at, // unix seconds
    // Get on Board publishes salaries in US dollars per month
    salary: salaryFrom(a.min_salary, a.max_salary, 'USD', 'month'),
  });
}

export const getonbrd: JobSourceAdapter = {
  name: 'getonbrd',
  enabled: ctx => servesCountry('getonbrd', ctx),
  async fetchJobs(ctx) {
    const out: NormalizedJob[] = [];
    for (const term of searches(ctx)) {
      const data = await ctx.http.json<{ data?: GetOnBoardJob[] }>(
        `https://www.getonbrd.com/api/v0/search/jobs?query=${encodeURIComponent(term)}&per_page=50&expand=["company"]`,
      );
      out.push(...compact((data.data ?? []).filter(j => ctx.relevant(j.attributes?.title ?? '')).map(mapGetOnBoard)));
    }
    return out;
  },
};

/* ---------------- MyCareersFuture (Singapore) ---------------- */

type McfJob = {
  uuid: string;
  title?: string;
  description?: string;
  postedCompany?: { name?: string };
  hiringCompany?: { name?: string } | null;
  address?: { districts?: { location?: string }[]; isOverseas?: boolean } | null;
  salary?: { minimum?: number; maximum?: number; type?: { salaryType?: string } } | null;
  metadata?: { jobDetailsUrl?: string; newPostingDate?: string; originalPostingDate?: string; isHideSalary?: boolean };
};

function mapMcf(j: McfJob): NormalizedJob | null {
  const s = j.salary;
  const district = j.address?.districts?.[0]?.location;
  return makeJob({
    source: 'mycareersfuture',
    externalId: j.uuid,
    company: j.hiringCompany?.name || j.postedCompany?.name,
    title: j.title,
    location: district ? `${district}, Singapore` : 'Singapore',
    description: htmlToText(j.description),
    url: j.metadata?.jobDetailsUrl ?? `https://www.mycareersfuture.gov.sg/job/${j.uuid}`,
    postedAt: j.metadata?.newPostingDate ?? j.metadata?.originalPostingDate,
    salary:
      s && !j.metadata?.isHideSalary ? salaryFrom(s.minimum, s.maximum, 'SGD', s.type?.salaryType ?? 'month') : null,
  });
}

export const mycareersfuture: JobSourceAdapter = {
  name: 'mycareersfuture',
  enabled: ctx => servesCountry('mycareersfuture', ctx),
  async fetchJobs(ctx) {
    const out: NormalizedJob[] = [];
    for (const term of searches(ctx)) {
      const data = await ctx.http.json<{ results?: McfJob[] }>(
        `https://api.mycareersfuture.gov.sg/v2/jobs?search=${encodeURIComponent(term)}&limit=50&sortBy=new_posting_date`,
      );
      out.push(...compact((data.results ?? []).filter(j => ctx.relevant(j.title ?? '')).map(mapMcf)));
    }
    return out;
  },
};
