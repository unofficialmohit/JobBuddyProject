import { parseAtsUrl, workdayHost } from '@core/modules/jobs/ats-url';
import { BOARD_CATALOG } from '@core/modules/jobs/board-catalog-data';
import { CAREER_PAGES, READ_ANYWAY, READ_IN_BROWSER } from '@core/modules/jobs/career-pages-data';
import { SEED_BOARDS } from '@core/modules/jobs/seed-boards';
import { companyKey, simplify } from '@core/modules/jobs/text';
import type { AtsType, Board } from '@core/modules/jobs/types';

/*
 * Company websites shipped with the app: career pages and company job boards. A refresh reads a small, rotating
 * slice of the boards; the background scan (site-scan.ts) goes through all of them, one at a time.
 */

/** Hard cap per refresh. */
export const MAX_CATALOG_BOARDS = 60;

type Entry = { name: string; key: string; url: string; host: string; board: Board | null };

let parsed: Entry[] | null = null;

/** The public jobs page of a board. */
const BOARD_URL: Record<AtsType, (slug: string) => string> = {
  greenhouse: slug => `https://boards.greenhouse.io/${slug}`,
  lever: slug => `https://jobs.lever.co/${slug}`,
  ashby: slug => `https://jobs.ashbyhq.com/${slug}`,
  // slug: tenant/wdN/site
  workday: slug => {
    const [tenant, host, site] = slug.split('/');
    return `https://${workdayHost(tenant!, host!)}/${site}`;
  },
  workable: slug => `https://apply.workable.com/${slug}`,
  pinpoint: slug => `https://${slug}.pinpointhq.com`,
  recruitee: slug => `https://${slug}.recruitee.com`,
  smartrecruiters: slug => `https://jobs.smartrecruiters.com/${slug}`,
  teamtailor: slug => `https://${slug}.teamtailor.com/jobs`,
};

/**
 * The catalogue: career pages (those on a known ATS turned into company boards) plus the shipped board list, one
 * entry per company. A board's host is the company's own domain when known, so country domains still count as local.
 */
function entries(): Entry[] {
  if (!parsed) {
    const seen = new Set<string>();
    parsed = [...pageEntries(), ...catalogEntries()].filter(e => !seen.has(e.key) && !!seen.add(e.key));
  }
  return parsed;
}

function boardEntry(board: Board): Entry {
  const url = BOARD_URL[board.type](board.slug);
  return {
    name: board.company,
    key: companyKey(board.company),
    url,
    host: board.domain ?? new URL(url).hostname,
    board,
  };
}

function catalogEntries(): Entry[] {
  return BOARD_CATALOG.map(([type, slug, company, domain]) => boardEntry({ type, slug, company, domain }));
}

function pageEntries(): Entry[] {
  return CAREER_PAGES.flatMap(([name, url]) => {
    let host: string;
    try {
      host = new URL(url).hostname.toLowerCase();
    } catch {
      return [];
    }
    const link = parseAtsUrl(url);
    const board: Board | null = link ? { type: link.type, slug: link.slug, company: name, domain: null } : null;
    return [{ name, key: companyKey(name), url, host, board }];
  });
}

/** `slice` of `items` starting at a day-based offset, wrapping around, so each day reads the next group. */
function rotate<T>(items: readonly T[], take: number, day: number): T[] {
  if (take <= 0 || !items.length) return [];
  const start = (day * take) % items.length;
  return Array.from({ length: Math.min(take, items.length) }, (_, i) => items[(start + i) % items.length]!);
}

/**
 * Takes up to `cap` items: the first (priority) tier first, then the remaining slots split evenly between the
 * local and the other tiers, each rotating by day, so the local group never starves the rest of the list.
 */
function pickTiered<T>(tiers: readonly [readonly T[], readonly T[], readonly T[]], cap: number, day: number): T[] {
  const [priority, local, rest] = tiers;
  const out = rotate(priority, cap, day);
  const room = cap - out.length;
  const localTake = Math.min(local.length, Math.max(Math.ceil(room / 2), room - rest.length));
  out.push(...rotate(local, localTake, day), ...rotate(rest, room - localTake, day));
  return out;
}

type Locality = {
  /** company keys already in the user's data */
  known: ReadonlySet<string>;
  country: string;
  cities: readonly string[];
};

/** 0: a company the user already has jobs or contacts at · 1: a local site (country domain, city in the address) · 2: the rest */
function tiers(opts: Locality): (e: Entry) => 0 | 1 | 2 {
  const cities = opts.cities.map(c => simplify(c).replace(/ /g, '-')).filter(Boolean);
  const tld = `.${opts.country.toLowerCase()}`;
  return e => {
    if (opts.known.has(e.key)) return 0;
    return e.host.endsWith(tld) || cities.some(c => e.url.toLowerCase().includes(c)) ? 1 : 2;
  };
}

/**
 * The catalogue boards one refresh reads: known companies first, then a mix of local ones and the rest. Each group
 * rotates with the day (whole days since the epoch), so every board is reached over time.
 */
export function pickCatalogBoards(opts: Locality & { day: number }): Board[] {
  const tierOf = tiers(opts);
  const boards = entries().filter(e => e.board);
  const [known, local, rest] = [0, 1, 2].map(t => boards.filter(e => tierOf(e) === t)) as [Entry[], Entry[], Entry[]];
  return pickTiered([known, local, rest], MAX_CATALOG_BOARDS, opts.day).map(e => e.board!);
}

/** One company website for the background scan: a job board read through its API, or a plain career page. */
export type CompanySite = {
  key: string;
  name: string;
  url: string;
  board: Board | null;
  /** read the page even where its robots.txt asks not to (READ_ANYWAY) */
  ignoreRobots?: boolean;
  /** the site answers only a real browser: it is read through the phone app's own (READ_IN_BROWSER) */
  inBrowser?: boolean;
};

/**
 * Every company website, one per company, in the order to read them: the user's own boards and pages, companies
 * they know, local ones, then the rest. `shipped` replaces the shipped list (tests pass a few).
 */
export function companySites(
  opts: Locality & {
    boards: readonly Board[];
    pages: readonly { name: string; url: string }[];
    shipped?: CompanySite[];
  },
): CompanySite[] {
  const tierOf = tiers(opts);
  const shipped = opts.shipped
    ? opts.shipped.map(s => ({ ...s, host: new URL(s.url).hostname }))
    : [...SEED_BOARDS.map(boardEntry), ...entries()];
  const own = opts.pages.map(({ name, url }) => ({ name, url, key: companyKey(name), board: null }));
  const byTier = [0, 1, 2].flatMap(t => shipped.filter(e => tierOf(e) === t));
  const out = new Map<string, CompanySite>();
  for (const { key, name, url, board } of [...own, ...opts.boards.map(boardEntry), ...byTier]) {
    if (!key || out.has(key)) continue;
    const site: CompanySite = { key, name, url, board };
    if (READ_ANYWAY.has(url)) site.ignoreRobots = true;
    if (READ_IN_BROWSER.has(url)) site.inBrowser = true;
    out.set(key, site);
  }
  return [...out.values()];
}
