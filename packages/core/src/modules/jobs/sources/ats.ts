import { workdayHost } from '@core/modules/jobs/ats-url';
import { HttpError, mapLimit, type Http } from '@core/modules/jobs/http';
import { salaryFrom, type Salary } from '@core/modules/jobs/infer';
import { compact, makeJob, parseRssItems, relativePosted } from '@core/modules/jobs/sources/common';
import { htmlToText } from '@core/modules/jobs/text';
import type { AtsType, Board, JobSourceAdapter, NormalizedJob, SourceContext } from '@core/modules/jobs/types';
import { countryName } from '@core/modules/matching/location';

/* Company job boards. Each type has a board scan (for refresh) and a single-posting fetch (for paste-link import). */

/** Boards read at once per type. Workday shares one rate limit across every company, so it goes gently. */
const BOARD_CONCURRENCY: Partial<Record<AtsType, number>> = { workday: 2 };

type FetchBoard = (ctx: SourceContext, board: Board) => Promise<NormalizedJob[]>;
const boardFetchers = {} as Record<AtsType, FetchBoard>;

/** Reads one company's board. Throws when it cannot be read (a refresh logs and skips such boards). */
export const fetchBoard: FetchBoard = (ctx, board) => boardFetchers[board.type](ctx, board);

/**
 * Runs one board fetcher over every board of its type. A failing board is logged and skipped;
 * once the host answers 429 the remaining boards of that type are skipped for this refresh.
 */
function boardAdapter(type: AtsType, fetchOne: FetchBoard): JobSourceAdapter {
  boardFetchers[type] = fetchOne;
  return {
    name: type,
    enabled: ctx => ctx.boards.some(b => b.type === type),
    async fetchJobs(ctx) {
      const boards = ctx.boards.filter(b => b.type === type);
      let limited = false;
      const results = await mapLimit(boards, BOARD_CONCURRENCY[type] ?? 4, async board => {
        if (limited) return [];
        try {
          return await fetchOne(ctx, board);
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

/** slug "tenant/wdN/site" (just "wd" without a data centre) → API and public bases. A hyphen in the host tenant is an underscore in the API path. */
function workdayBases(slug: string): { api: string; site: string; headers: Record<string, string> } | null {
  const [tenant, wd, site] = slug.split('/');
  if (!tenant || !wd || !site || !/^[\w-]+$/.test(tenant) || !/^wd[\w-]*$/.test(wd)) return null;
  const host = `https://${workdayHost(tenant, wd)}`;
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

/* ---------------- Workable ---------------- */

type WorkableJob = {
  title?: string;
  shortcode?: string;
  url?: string;
  telecommuting?: boolean;
  published_on?: string;
  created_at?: string;
  city?: string;
  state?: string;
  country?: string;
  locations?: { city?: string; region?: string; country?: string; hidden?: boolean }[];
  description?: string;
};

function mapWorkable(board: Board, j: WorkableJob): NormalizedJob | null {
  const place = (...bits: (string | undefined)[]) => [...new Set(bits.filter(Boolean))].join(', ');
  const listed = (j.locations ?? []).filter(l => !l.hidden).map(l => place(l.city, l.region, l.country));
  const places = listed.length ? listed : [place(j.city, j.state, j.country)];
  return makeJob({
    source: 'workable',
    externalId: j.shortcode,
    company: board.company,
    title: j.title,
    location: [...new Set(places.filter(Boolean))].join('; '),
    declaredMode: j.telecommuting ? 'remote' : null,
    description: htmlToText(j.description),
    url: j.url ?? (j.shortcode ? `https://apply.workable.com/j/${j.shortcode}` : ''),
    postedAt: j.published_on ?? j.created_at,
    ...ats(board),
  });
}

/** Every open job of a Workable account, with descriptions, in one request. */
const workableBoard = (http: Http, slug: string) =>
  http.json<{ jobs?: WorkableJob[] }>(
    `https://apply.workable.com/api/v1/widget/accounts/${slugPart(slug)}?details=true`,
  );

export const workable = boardAdapter('workable', async (ctx, board) => {
  const data = await workableBoard(ctx.http, board.slug);
  return compact((data.jobs ?? []).filter(j => ctx.relevant(j.title ?? '')).map(j => mapWorkable(board, j)));
});

/* ---------------- Pinpoint ---------------- */

type PinpointJob = {
  id?: string | number;
  title?: string;
  url?: string;
  workplace_type?: string;
  location?: { city?: string; province?: string; name?: string } | null;
  description?: string;
  key_responsibilities?: string;
  key_responsibilities_header?: string;
  skills_knowledge_expertise?: string;
  skills_knowledge_expertise_header?: string;
  benefits?: string;
  benefits_header?: string;
  compensation_visible?: boolean;
  compensation_minimum?: number | null;
  compensation_maximum?: number | null;
  compensation_currency?: string | null;
  compensation_frequency?: string | null;
};

function mapPinpoint(board: Board, j: PinpointJob): NormalizedJob | null {
  const section = (header: string | undefined, body: string | undefined) =>
    body ? [header, htmlToText(body)].filter(Boolean).join('\n') : '';
  const l = j.location;
  return makeJob({
    source: 'pinpoint',
    externalId: j.id,
    company: board.company,
    title: j.title,
    location: l ? [...new Set([l.city, l.province, l.name].filter(Boolean))].join(', ') : '',
    declaredMode: j.workplace_type,
    description: [
      htmlToText(j.description),
      section(j.key_responsibilities_header, j.key_responsibilities),
      section(j.skills_knowledge_expertise_header, j.skills_knowledge_expertise),
      section(j.benefits_header, j.benefits),
    ]
      .filter(Boolean)
      .join('\n\n'),
    url: j.url,
    salary: j.compensation_visible
      ? salaryFrom(j.compensation_minimum, j.compensation_maximum, j.compensation_currency, j.compensation_frequency)
      : null,
    ...ats(board),
  });
}

/** Every open job of a Pinpoint site (slug = the "acme" of acme.pinpointhq.com), with descriptions. */
const pinpointBoard = (http: Http, slug: string) =>
  http.json<{ data?: PinpointJob[] }>(`https://${slugPart(slug)}.pinpointhq.com/postings.json`);

export const pinpoint = boardAdapter('pinpoint', async (ctx, board) => {
  const data = await pinpointBoard(ctx.http, board.slug);
  return compact((data.data ?? []).filter(j => ctx.relevant(j.title ?? '')).map(j => mapPinpoint(board, j)));
});

/* ---------------- Recruitee ---------------- */

type RecruiteeOffer = {
  id?: number;
  title?: string;
  careers_url?: string;
  location?: string;
  city?: string;
  country?: string;
  remote?: boolean;
  hybrid?: boolean;
  on_site?: boolean;
  published_at?: string;
  created_at?: string;
  description?: string;
  requirements?: string;
  company_name?: string;
  salary?: {
    min?: string | number | null;
    max?: string | number | null;
    currency?: string | null;
    period?: string | null;
  };
};

function mapRecruitee(board: Board, j: RecruiteeOffer): NormalizedJob | null {
  const s = j.salary;
  return makeJob({
    source: 'recruitee',
    externalId: j.id,
    company: j.company_name || board.company,
    title: j.title,
    location: j.location || [j.city, j.country].filter(Boolean).join(', '),
    declaredMode: j.remote ? 'remote' : j.hybrid ? 'hybrid' : j.on_site ? 'onsite' : null,
    description: [htmlToText(j.description), htmlToText(j.requirements)].filter(Boolean).join('\n\n'),
    url: j.careers_url,
    postedAt: j.published_at ?? j.created_at,
    salary: s ? salaryFrom(Number(s.min) || null, Number(s.max) || null, s.currency, s.period) : null,
    ...ats(board),
  });
}

/** Every open offer of a Recruitee company (slug = the "acme" of acme.recruitee.com), with descriptions. */
const recruiteeBoard = (http: Http, slug: string) =>
  http.json<{ offers?: RecruiteeOffer[] }>(`https://${slugPart(slug)}.recruitee.com/api/offers/`);

export const recruitee = boardAdapter('recruitee', async (ctx, board) => {
  const data = await recruiteeBoard(ctx.http, board.slug);
  return compact((data.offers ?? []).filter(j => ctx.relevant(j.title ?? '')).map(j => mapRecruitee(board, j)));
});

/* ---------------- SmartRecruiters ---------------- */

type SmartPosting = {
  id: string;
  name?: string;
  releasedDate?: string;
  company?: { name?: string; identifier?: string };
  location?: {
    city?: string;
    region?: string;
    country?: string;
    remote?: boolean;
    hybrid?: boolean;
    fullLocation?: string;
  };
  postingUrl?: string;
  jobAd?: { sections?: Record<string, { title?: string; text?: string } | undefined> };
};

/** Big employers list thousands of postings: read the newest pages only, and details for relevant titles. */
const SMART_PAGE = 100;
const SMART_MAX_PAGES = 3;
const SMART_MAX_DETAILS = 30;
const smartBase = (slug: string) => `https://api.smartrecruiters.com/v1/companies/${slugPart(slug)}/postings`;

/** "de" → "Germany" for display; the code itself (upper-cased) when the runtime has no region names. */
function regionName(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code.toUpperCase()) ?? code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

function mapSmart(board: Board, j: SmartPosting): NormalizedJob | null {
  const l = j.location;
  const sections = j.jobAd?.sections ?? {};
  const description = ['jobDescription', 'qualifications', 'additionalInformation', 'companyDescription']
    .map(k => sections[k])
    .filter(x => x?.text)
    .map(x => [x!.title, htmlToText(x!.text)].filter(Boolean).join('\n'))
    .join('\n\n');
  return makeJob({
    source: 'smartrecruiters',
    externalId: j.id,
    company: j.company?.name || board.company,
    title: j.name,
    location:
      l?.fullLocation || [l?.city, l?.region, l?.country ? regionName(l.country) : null].filter(Boolean).join(', '),
    declaredMode: l?.remote ? 'remote' : l?.hybrid ? 'hybrid' : null,
    description,
    url:
      j.postingUrl || `https://jobs.smartrecruiters.com/${encodeURIComponent(board.slug)}/${encodeURIComponent(j.id)}`,
    postedAt: j.releasedDate,
    ...ats(board),
  });
}

export const smartrecruiters = boardAdapter('smartrecruiters', async (ctx, board) => {
  const base = smartBase(board.slug);
  const listed: SmartPosting[] = [];
  for (let page = 0; page < SMART_MAX_PAGES; page++) {
    const data = await ctx.http.json<{ content?: SmartPosting[]; totalFound?: number }>(
      `${base}?limit=${SMART_PAGE}&offset=${page * SMART_PAGE}`,
    );
    listed.push(...(data.content ?? []));
    if ((data.content ?? []).length < SMART_PAGE || listed.length >= (data.totalFound ?? 0)) break;
  }
  // the list has no description: fetch details only for relevant titles
  const wanted = listed.filter(j => ctx.relevant(j.name ?? '')).slice(0, SMART_MAX_DETAILS);
  const details = await mapLimit(wanted, 3, j => ctx.http.json<SmartPosting>(`${base}/${encodeURIComponent(j.id)}`));
  return compact(
    wanted.map((j, i) => mapSmart(board, details[i]?.status === 'fulfilled' ? { ...j, ...details[i].value } : j)),
  );
});

/* ---------------- Teamtailor ---------------- */

/** Teamtailor's public feed is RSS (its JSON API needs a key): acme.teamtailor.com/jobs.rss */
const teamtailorFeed = (http: Http, slug: string) => http.text(`https://${slugPart(slug)}.teamtailor.com/jobs.rss`);

function mapTeamtailor(board: Board, item: Record<string, string>): NormalizedJob | null {
  const status = (item.remotestatus ?? '').toLowerCase();
  return makeJob({
    source: 'teamtailor',
    externalId: item.guid || item.link,
    company: board.company,
    title: item.title,
    location: [item['tt:city'] || item['tt:name'], item['tt:country']].filter(Boolean).join(', '),
    declaredMode: status === 'fully' || status === 'remote' ? 'remote' : status === 'hybrid' ? 'hybrid' : null,
    description: htmlToText(item.description),
    url: item.link,
    postedAt: item.pubdate,
    ...ats(board),
  });
}

export const teamtailor = boardAdapter('teamtailor', async (ctx, board) => {
  const items = parseRssItems(await teamtailorFeed(ctx.http, board.slug));
  return compact(items.filter(i => ctx.relevant(i.title ?? '')).map(i => mapTeamtailor(board, i)));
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
    case 'workable': {
      const job = (await workableBoard(http, board.slug)).jobs?.find(j => j.shortcode === jobId);
      return job ? mapWorkable(board, job) : null;
    }
    case 'pinpoint': {
      const job = (await pinpointBoard(http, board.slug)).data?.find(j => j.url?.includes(`/postings/${jobId}`));
      return job ? mapPinpoint(board, job) : null;
    }
    case 'recruitee': {
      const job = (await recruiteeBoard(http, board.slug)).offers?.find(
        j => String(j.id) === jobId || j.careers_url?.includes(`/o/${jobId}`),
      );
      return job ? mapRecruitee(board, job) : null;
    }
    case 'smartrecruiters':
      return mapSmart(board, await http.json<SmartPosting>(`${smartBase(board.slug)}/${encodeURIComponent(jobId)}`));
    case 'teamtailor': {
      const item = parseRssItems(await teamtailorFeed(http, board.slug)).find(i => i.link?.includes(`/jobs/${jobId}`));
      return item ? mapTeamtailor(board, item) : null;
    }
  }
}
