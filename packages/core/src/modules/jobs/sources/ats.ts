import { HttpError, mapLimit, type Http } from '@core/modules/jobs/http';
import { salaryFrom, type Salary } from '@core/modules/jobs/infer';
import { compact, makeJob, relativePosted } from '@core/modules/jobs/sources/common';
import { htmlToText } from '@core/modules/jobs/text';
import type { AtsType, Board, JobSourceAdapter, NormalizedJob, SourceContext } from '@core/modules/jobs/types';
import { countryName } from '@core/modules/matching/location';

/* Company job boards. Each type has a board scan (for refresh) and a single-posting fetch (for paste-link import). */

/** Boards read at once per type. Workday shares one rate limit across every company, so it goes gently. */
const BOARD_CONCURRENCY: Partial<Record<AtsType, number>> = { workday: 2 };

/**
 * Runs one board fetcher over every board of its type. A failing board is logged and skipped;
 * once the host answers 429 the remaining boards of that type are skipped for this refresh.
 */
function boardAdapter(
  type: AtsType,
  fetchBoard: (ctx: SourceContext, board: Board) => Promise<NormalizedJob[]>,
): JobSourceAdapter {
  return {
    name: type,
    enabled: ctx => ctx.boards.some(b => b.type === type),
    async fetchJobs(ctx) {
      const boards = ctx.boards.filter(b => b.type === type);
      let limited = false;
      const results = await mapLimit(boards, BOARD_CONCURRENCY[type] ?? 4, async board => {
        if (limited) return [];
        try {
          return await fetchBoard(ctx, board);
        } catch (err) {
          if (err instanceof HttpError && err.status === 429) {
            if (!limited) ctx.log(`${type}: rate-limited, skipping the rest of its boards this time`);
            limited = true;
            return [];
          }
          throw err;
        }
      });
      return results.flatMap((r, i) => {
        if (r.status === 'fulfilled') return r.value;
        ctx.log(`${type}/${boards[i]!.slug}: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`);
        return [];
      });
    },
  };
}

const slugPart = (s: string) => encodeURIComponent(s.trim());
const ats = (board: Board) => ({ ats: { type: board.type, slug: board.slug }, companyDomain: board.domain });

/* ---------------- Greenhouse ---------------- */

type GreenhouseJob = {
  id: number;
  title: string;
  absolute_url: string;
  location?: { name?: string } | null;
  offices?: { name?: string }[];
  content?: string;
  first_published?: string;
  updated_at?: string;
  company_name?: string;
};

const WORK_MODE_ONLY = /^\s*(remote|hybrid|on-?site|in office|flexible)\s*$/i;
const GREENHOUSE_MAX_DETAILS = 40;
const greenhouseBase = (slug: string) => `https://boards-api.greenhouse.io/v1/boards/${slugPart(slug)}/jobs`;

function mapGreenhouse(board: Board, j: GreenhouseJob): NormalizedJob | null {
  const name = j.location?.name ?? '';
  const offices = (j.offices ?? []).map(o => o.name).filter(Boolean);
  return makeJob({
    source: 'greenhouse',
    externalId: j.id,
    company: j.company_name || board.company,
    title: j.title,
    location: WORK_MODE_ONLY.test(name) && offices.length ? `${name}, ${offices.join('; ')}` : name,
    description: htmlToText(j.content),
    url: j.absolute_url,
    postedAt: j.first_published ?? j.updated_at,
    ...ats(board),
  });
}

export const greenhouse = boardAdapter('greenhouse', async (ctx, board) => {
  const base = greenhouseBase(board.slug);
  // the list without content is small even for boards with hundreds of openings; details only for relevant titles
  const list = await ctx.http.json<{ jobs?: GreenhouseJob[] }>(base);
  const wanted = (list.jobs ?? []).filter(j => ctx.relevant(j.title ?? '')).slice(0, GREENHOUSE_MAX_DETAILS);
  const details = await mapLimit(wanted, 3, j => ctx.http.json<GreenhouseJob>(`${base}/${j.id}`));
  return compact(
    wanted.map((listed, i) =>
      mapGreenhouse(board, details[i]?.status === 'fulfilled' ? { ...listed, ...details[i].value } : listed),
    ),
  );
});

/* ---------------- Lever ---------------- */

type LeverJob = {
  id: string;
  text: string;
  hostedUrl: string;
  createdAt?: number;
  workplaceType?: string;
  categories?: { location?: string; allLocations?: string[] };
  descriptionPlain?: string;
  lists?: { text?: string; content?: string }[];
  additionalPlain?: string;
  salaryDescriptionPlain?: string;
  salaryRange?: { min?: number; max?: number; currency?: string; interval?: string } | null;
};

const LEVER_INTERVALS = new Set([
  'per-hour-wage',
  'per-day-wage',
  'per-week-wage',
  'per-month-salary',
  'per-year-salary',
]);

/** Boards hosted in Lever's EU region answer 404 on the global host. */
async function leverGet<T>(http: Http, path: string): Promise<T> {
  try {
    return await http.json<T>(`https://api.lever.co/v0/postings/${path}`);
  } catch (err) {
    if (err instanceof HttpError && err.status === 404)
      return http.json<T>(`https://api.eu.lever.co/v0/postings/${path}`);
    throw err;
  }
}

function mapLever(board: Board, j: LeverJob): NormalizedJob | null {
  const r = j.salaryRange;
  const salary =
    r && LEVER_INTERVALS.has(r.interval ?? '')
      ? salaryFrom(r.min ?? r.max, r.max ?? r.min, r.currency, r.interval)
      : null;
  const locations = [j.categories?.location, ...(j.categories?.allLocations ?? [])].filter((x): x is string => !!x);
  const description = [
    j.descriptionPlain,
    ...(j.lists ?? []).map(l => `${l.text ?? ''}\n${htmlToText(l.content)}`),
    j.salaryDescriptionPlain,
    j.additionalPlain,
  ]
    .filter(Boolean)
    .join('\n\n');
  return makeJob({
    source: 'lever',
    externalId: j.id,
    company: board.company,
    title: j.text,
    location: [...new Set(locations)].join('; '),
    declaredMode: j.workplaceType === 'unspecified' ? null : j.workplaceType,
    description,
    url: j.hostedUrl,
    postedAt: j.createdAt,
    salary,
    ...ats(board),
  });
}

export const lever = boardAdapter('lever', async (ctx, board) => {
  const postings = await leverGet<LeverJob[]>(ctx.http, `${slugPart(board.slug)}?mode=json`);
  return compact(postings.filter(j => ctx.relevant(j.text ?? '')).map(j => mapLever(board, j)));
});

/* ---------------- Ashby ---------------- */

type AshbyComponent = {
  compensationType?: string;
  interval?: string;
  currencyCode?: string;
  minValue?: number;
  maxValue?: number;
};
type AshbyJob = {
  id: string;
  title: string;
  jobUrl: string;
  location?: string;
  secondaryLocations?: { location?: string }[];
  workplaceType?: string;
  isRemote?: boolean;
  isListed?: boolean;
  publishedAt?: string;
  descriptionPlain?: string;
  compensation?: { compensationTiers?: { components?: AshbyComponent[] }[]; summaryComponents?: AshbyComponent[] };
};

function ashbySalary(comp: AshbyJob['compensation']): Salary | null {
  const parts = [
    ...(comp?.summaryComponents ?? []),
    ...(comp?.compensationTiers ?? []).flatMap(t => t.components ?? []),
  ].filter(c => c.compensationType === 'Salary' && (c.minValue || c.maxValue));
  const salaries = compact(parts.map(c => salaryFrom(c.minValue, c.maxValue, c.currencyCode, c.interval)));
  if (!salaries.length) return null;
  // the widest range across tiers
  const lows = compact(salaries.map(s => s.min));
  const highs = compact(salaries.map(s => s.max));
  return {
    ...salaries[0]!,
    min: lows.length ? Math.min(...lows) : null,
    max: highs.length ? Math.max(...highs) : null,
  };
}

const mapAshby = (board: Board, j: AshbyJob): NormalizedJob | null =>
  makeJob({
    source: 'ashby',
    externalId: j.id,
    company: board.company,
    title: j.title,
    location: [j.location, ...(j.secondaryLocations ?? []).map(l => l.location)].filter(Boolean).join('; '),
    declaredMode: j.workplaceType ?? (j.isRemote ? 'remote' : null),
    description: j.descriptionPlain,
    url: j.jobUrl,
    postedAt: j.publishedAt,
    salary: ashbySalary(j.compensation),
    ...ats(board),
  });

const ashbyBoard = (http: Http, slug: string) =>
  http.json<{ jobs?: AshbyJob[] }>(
    `https://api.ashbyhq.com/posting-api/job-board/${slugPart(slug)}?includeCompensation=true`,
  );

export const ashby = boardAdapter('ashby', async (ctx, board) => {
  const data = await ashbyBoard(ctx.http, board.slug);
  return compact(
    (data.jobs ?? []).filter(j => j.isListed !== false && ctx.relevant(j.title ?? '')).map(j => mapAshby(board, j)),
  );
});

/* ---------------- Workday ---------------- */

type WorkdayFacet = { facetParameter?: string; descriptor?: string; id?: string; values?: WorkdayFacet[] };
type WorkdayListItem = {
  title?: string;
  externalPath?: string;
  locationsText?: string;
  postedOn?: string;
  remoteType?: string;
};
type WorkdayDetail = {
  jobPostingInfo?: {
    title?: string;
    jobDescription?: string;
    location?: string;
    additionalLocations?: string[];
    startDate?: string;
    postedOn?: string;
    remoteType?: string;
    externalUrl?: string;
    jobReqId?: string;
  };
  hiringOrganization?: { name?: string };
};

/** slug "tenant/wdN/site" → API and public bases. A hyphen in the host tenant is an underscore in the API path. */
function workdayBases(slug: string): { api: string; site: string; headers: Record<string, string> } | null {
  const [tenant, wd, site] = slug.split('/');
  if (!tenant || !wd || !site || !/^[\w-]+$/.test(tenant) || !/^wd[\w-]*$/.test(wd)) return null;
  const host = `https://${tenant}.${wd}.myworkdayjobs.com`;
  const sitePath = `${host}/${encodeURIComponent(site)}`;
  return {
    api: `${host}/wday/cxs/${tenant.replace(/-/g, '_')}/${encodeURIComponent(site)}`,
    site: sitePath,
    headers: { accept: 'application/json', origin: host, referer: `${sitePath}/` },
  };
}

/** Finds the facet that filters to one country (tenants name it locationCountry or locationHierarchy1). */
export function workdayCountryFacet(
  facets: WorkdayFacet[] | undefined,
  country: string | null,
): Record<string, string[]> | null {
  if (!country) return null;
  const walk = (nodes: WorkdayFacet[], param: string): Record<string, string[]> | null => {
    for (const n of nodes) {
      if (n.values) {
        const hit = walk(n.values, n.facetParameter ?? param);
        if (hit) return hit;
      } else if (n.id && /country|hierarchy1/i.test(param) && n.descriptor?.toLowerCase().startsWith(country)) {
        return { [param]: [n.id] };
      }
    }
    return null;
  };
  return walk(facets ?? [], '');
}

function mapWorkday(
  board: Board,
  site: string,
  externalPath: string,
  detail: WorkdayDetail | null,
  item: WorkdayListItem = {},
) {
  const info = detail?.jobPostingInfo;
  const locations = [info?.location ?? item.locationsText, ...(info?.additionalLocations ?? [])].filter(Boolean);
  return makeJob({
    source: 'workday',
    externalId: info?.jobReqId ?? externalPath.split('/').pop(),
    company: detail?.hiringOrganization?.name || board.company,
    title: info?.title ?? item.title,
    location: locations.join('; '),
    declaredMode: info?.remoteType ?? item.remoteType,
    description: htmlToText(info?.jobDescription),
    url: info?.externalUrl ?? `${site}${externalPath}`,
    postedAt: info?.startDate ?? relativePosted(info?.postedOn ?? item.postedOn),
    ...ats(board),
  });
}

const WORKDAY_PAGE = 20;
const WORKDAY_MAX_PAGES = 2;
const WORKDAY_MAX_DETAILS = 25;

export const workday = boardAdapter('workday', async (ctx, board) => {
  const bases = workdayBases(board.slug);
  if (!bases) throw new Error('bad workday board, expected tenant/wdN/site');
  type ListResponse = { jobPostings?: WorkdayListItem[]; facets?: WorkdayFacet[] };
  const list = (searchText: string, offset: number, appliedFacets: Record<string, string[]>, limit = WORKDAY_PAGE) =>
    ctx.http.postJson<ListResponse>(
      `${bases.api}/jobs`,
      { appliedFacets, limit, offset, searchText },
      { headers: bases.headers },
    );

  // big tenants hire worldwide: filter to the user's country when the board offers that facet
  const probe = await list('', 0, {}, 1);
  const facets = workdayCountryFacet(probe.facets, countryName(ctx.query.country)) ?? {};

  // one search per designation keeps the list short; Workday's own search ranks by relevance
  const searches = ctx.query.designations.length ? ctx.query.designations.slice(0, 3) : [''];
  const seen = new Map<string, WorkdayListItem>();
  for (const searchText of searches) {
    for (let page = 0; page < WORKDAY_MAX_PAGES; page++) {
      const items = (await list(searchText, page * WORKDAY_PAGE, facets)).jobPostings ?? [];
      for (const item of items)
        if (item.externalPath && !seen.has(item.externalPath)) seen.set(item.externalPath, item);
      if (items.length < WORKDAY_PAGE) break;
    }
  }

  // the list has no description: fetch details only for relevant titles
  const wanted = [...seen.values()].filter(j => ctx.relevant(j.title ?? '')).slice(0, WORKDAY_MAX_DETAILS);
  const details = await mapLimit(wanted, 3, j =>
    ctx.http.json<WorkdayDetail>(`${bases.api}${j.externalPath}`, { headers: bases.headers }),
  );
  return compact(
    wanted.map((item, i) =>
      mapWorkday(
        board,
        bases.site,
        item.externalPath!,
        details[i]?.status === 'fulfilled' ? details[i].value : null,
        item,
      ),
    ),
  );
});

/* ---------------- one posting (paste-link import) ---------------- */

/** Fetches a single posting from its board API. `jobId` is the posting id, or the "/job/…" path on Workday. */
export async function fetchPosting(http: Http, board: Board, jobId: string): Promise<NormalizedJob | null> {
  switch (board.type) {
    case 'greenhouse':
      return mapGreenhouse(board, await http.json<GreenhouseJob>(`${greenhouseBase(board.slug)}/${slugPart(jobId)}`));
    case 'lever':
      return mapLever(board, await leverGet<LeverJob>(http, `${slugPart(board.slug)}/${slugPart(jobId)}`));
    case 'ashby': {
      const job = (await ashbyBoard(http, board.slug)).jobs?.find(j => j.id === jobId);
      return job ? mapAshby(board, job) : null;
    }
    case 'workday': {
      const bases = workdayBases(board.slug);
      if (!bases || !jobId.startsWith('/job/')) return null;
      const detail = await http.json<WorkdayDetail>(`${bases.api}${jobId}`, { headers: bases.headers });
      return mapWorkday(board, bases.site, jobId, detail);
    }
  }
}
