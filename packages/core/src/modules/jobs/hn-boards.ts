import { parseAtsUrl } from '@core/modules/jobs/ats-url';
import type { Http } from '@core/modules/jobs/http';
import { nameFromSlug } from '@core/modules/jobs/import';
import { parseHnHeader } from '@core/modules/jobs/sources/feeds';
import { htmlToText } from '@core/modules/jobs/text';
import type { Board } from '@core/modules/jobs/types';

/**
 * Company job boards found on Hacker News: Greenhouse, Lever and Ashby links in recent comments (the monthly
 * "Who is hiring?" threads and anything else) and in YC job posts. Startups post these links themselves, so this
 * reaches far more small companies than the shipped list. Read through the free HN Algolia API, no key needed.
 */

const API = 'https://hn.algolia.com/api/v1';
/** hosts searched for; each search is one call */
const HOSTS = ['jobs.lever.co', 'boards.greenhouse.io', 'job-boards.greenhouse.io', 'jobs.ashbyhq.com'] as const;
const LOOKBACK_DAYS = 180;
const HITS = 300;
/** only the fields read here, no highlighting: answers are a fraction of the size */
const FIELDS = '&attributesToRetrieve=comment_text,story_text,url,created_at_i&attributesToHighlight=';
const LINK_RE = /https?:\/\/[^\s<>"'|)\]]+/g;

type Hit = {
  created_at_i?: number;
  comment_text?: string | null;
  story_text?: string | null;
  url?: string | null;
};

export type FoundBoard = Board & { seenAt: number };
type Found = FoundBoard & { named: boolean };

const keyOf = (b: Pick<Board, 'type' | 'slug'>) => `${b.type}:${b.slug.toLowerCase()}`;

/**
 * The boards linked from one HN text (comment HTML, story text or a URL). When the text links exactly one board and
 * starts with a "Company | Role | …" header, that header names the company; otherwise the name comes from the slug.
 */
export function boardsInText(html: string, seenAt: number): Found[] {
  const raw = html.replace(/&#x2F;/g, '/').replace(/&amp;/g, '&');
  const boards = new Map<string, Found>();
  for (const m of raw.matchAll(LINK_RE)) {
    const link = parseAtsUrl(m[0].replace(/[.,;:!?]+$/, ''));
    if (!link || link.type === 'workday') continue;
    const slug = link.slug.trim();
    // skip placeholders and junk ("embed", "jobs", one letter, spaces)
    if (!/^[\w.-]{2,80}$/.test(slug) || /^(embed|jobs|careers)$/i.test(slug)) continue;
    const b: Found = { type: link.type, slug, company: nameFromSlug(slug), domain: null, seenAt, named: false };
    if (!boards.has(keyOf(b))) boards.set(keyOf(b), b);
  }
  const header = boards.size === 1 ? parseHnHeader(htmlToText(html))?.company : undefined;
  if (header) for (const b of boards.values()) Object.assign(b, { company: header.slice(0, 120), named: true });
  return [...boards.values()];
}

/** Recent HN posts that link company job boards → one board per company, newest mention first. */
export async function discoverHnBoards(http: Http, nowSec: number): Promise<FoundBoard[]> {
  const since = nowSec - LOOKBACK_DAYS * 86_400;
  const searches = [
    ...HOSTS.map(
      h =>
        `${API}/search_by_date?query=${encodeURIComponent(`"${h}"`)}&tags=(comment,story,job)` +
        `&numericFilters=created_at_i>${since}&hitsPerPage=${HITS}${FIELDS}`,
    ),
    `${API}/search_by_date?tags=job&numericFilters=created_at_i>${since}&hitsPerPage=${HITS}${FIELDS}`,
  ];
  const results = await Promise.allSettled(searches.map(url => http.json<{ hits?: Hit[] }>(url, { retries: 0 })));
  const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failed && results.every(r => r.status === 'rejected')) throw failed.reason;

  const found = new Map<string, Found>();
  for (const r of results) {
    if (r.status !== 'fulfilled') continue;
    for (const hit of r.value.hits ?? []) {
      const text = [hit.comment_text, hit.story_text, hit.url].filter(Boolean).join(' ');
      for (const b of boardsInText(text, hit.created_at_i ?? 0)) {
        const seen = found.get(keyOf(b));
        if (!seen) found.set(keyOf(b), b);
        else {
          // keep the newest mention, and a name taken from a header over one made from the slug
          if (b.seenAt > seen.seenAt) seen.seenAt = b.seenAt;
          if (b.named && !seen.named) Object.assign(seen, { company: b.company, named: true });
        }
      }
    }
  }
  return [...found.values()].sort((a, b) => b.seenAt - a.seenAt).map(({ named: _named, ...b }) => b);
}

/**
 * The slice of discovered boards one refresh reads: the newest mentions first, then a slice that rotates daily, so
 * every board is read over a few days without one refresh making hundreds of calls.
 */
export function pickHnBoards(all: readonly FoundBoard[], max: number, day: number): FoundBoard[] {
  if (all.length <= max) return [...all];
  const fresh = Math.ceil(max / 2);
  const rest = all.slice(fresh);
  const start = (day * (max - fresh)) % rest.length;
  const rotated = [...rest.slice(start), ...rest.slice(0, start)].slice(0, max - fresh);
  return [...all.slice(0, fresh), ...rotated];
}
