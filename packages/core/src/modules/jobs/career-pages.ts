import { parseAtsUrl } from '@core/modules/jobs/ats-url';
import { BOARD_CATALOG } from '@core/modules/jobs/board-catalog-data';
import { CAREER_PAGES } from '@core/modules/jobs/career-pages-data';
import { companyKey, simplify } from '@core/modules/jobs/text';
import type { Board } from '@core/modules/jobs/types';

/* Company career pages shipped with the app. A refresh reads only a small, rotating slice of them. */

/** Hard caps per refresh: fast ATS APIs for boards, slower page reads for plain career pages. */
export const MAX_CATALOG_BOARDS = 60;
export const MAX_CATALOG_PAGES = 10;

type Entry = { name: string; key: string; url: string; host: string; board: Board | null };

let parsed: Entry[] | null = null;

/** The ATS API address of a board, used as its entry URL. */
const boardUrl = (b: Board) =>
  b.type === 'lever'
    ? `https://jobs.lever.co/${b.slug}`
    : b.type === 'ashby'
      ? `https://jobs.ashbyhq.com/${b.slug}`
      : `https://boards.greenhouse.io/${b.slug}`;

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

function catalogEntries(): Entry[] {
  return BOARD_CATALOG.map(([type, slug, name, domain]) => {
    const board: Board = { type, slug, company: name, domain };
    return {
      name,
      key: companyKey(name),
      url: boardUrl(board),
      host: domain ?? new URL(boardUrl(board)).hostname,
      board,
    };
  });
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

export type CareerPick = { boards: Board[]; pages: string[] };

/**
 * What to scan this refresh. Companies the user already has jobs or contacts at come first, then a mix of ones whose
 * site looks local (country domain, or the city in the address) and the rest. Each group rotates with the day,
 * so every company is reached over time without scanning all of them at once.
 */
export function pickCareerTargets(opts: {
  /** company keys already in the user's data */
  known: ReadonlySet<string>;
  country: string;
  cities: readonly string[];
  /** whole days since the epoch */
  day: number;
}): CareerPick {
  const cities = opts.cities.map(c => simplify(c).replace(/ /g, '-')).filter(Boolean);
  const tld = `.${opts.country.toLowerCase()}`;
  const tierOf = (e: Entry): number => {
    if (opts.known.has(e.key)) return 0;
    const local = e.host.endsWith(tld) || cities.some(c => e.url.toLowerCase().includes(c));
    return local ? 1 : 2;
  };
  const split = (list: Entry[]) => [0, 1, 2].map(t => list.filter(e => tierOf(e) === t)) as [Entry[], Entry[], Entry[]];
  const all = entries();
  const boardEntries = all.filter(e => e.board);
  const pageEntries = all.filter(e => !e.board);
  return {
    boards: pickTiered(split(boardEntries), MAX_CATALOG_BOARDS, opts.day).map(e => e.board!),
    pages: pickTiered(split(pageEntries), MAX_CATALOG_PAGES, opts.day).map(e => e.url),
  };
}
