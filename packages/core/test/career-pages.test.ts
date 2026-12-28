import { describe, expect, it } from 'vitest';
import { parseAtsUrl } from '@core/modules/jobs/ats-url';
import { CAREER_PAGES, READ_ANYWAY, READ_IN_BROWSER } from '@core/modules/jobs/career-pages-data';
import type { SourceContext } from '@core/modules/jobs/types';
import { companySites, MAX_CATALOG_BOARDS, pickCatalogBoards } from '@core/modules/jobs/career-pages';
import { readInBrowser } from '@core/modules/jobs/sources/scraper';
import { companyKey } from '@core/modules/jobs/text';

const who = { known: new Set<string>(), country: 'in', cities: [] };
const pick = (over: Partial<Parameters<typeof pickCatalogBoards>[0]> = {}) =>
  pickCatalogBoards({ ...who, day: 0, ...over });
const sites = (over: Partial<Parameters<typeof companySites>[0]> = {}) =>
  companySites({ ...who, boards: [], pages: [], ...over });

describe('career page catalogue', () => {
  it('ships valid, deduped entries', () => {
    expect(CAREER_PAGES.length).toBeGreaterThan(400);
    const urls = new Set<string>();
    for (const [name, url] of CAREER_PAGES) {
      expect(name.trim()).not.toBe('');
      expect(['http:', 'https:']).toContain(new URL(url).protocol);
      expect(urls.has(url)).toBe(false);
      urls.add(url);
    }
  });

  it('picks only boards for a refresh, never more than the cap', () => {
    for (let day = 0; day < 5; day++) {
      const boards = pick({ day });
      expect(boards.length).toBeGreaterThan(0);
      expect(boards.length).toBeLessThanOrEqual(MAX_CATALOG_BOARDS);
      expect(boards.every(b => b.type && b.slug)).toBe(true);
    }
  });

  it('rotates through the boards day by day and is stable within a day', () => {
    expect(pick({ day: 10 })).toEqual(pick({ day: 10 }));
    const total = sites().filter(s => s.board).length;
    const seen = new Set<string>();
    for (let day = 0; day < Math.ceil(total / (MAX_CATALOG_BOARDS / 2)) + 2; day++)
      for (const b of pick({ day })) seen.add(`${b.type}:${b.slug}`);
    expect(seen.size).toBeGreaterThan(total * 0.9);
  });
});

describe('every company site, for the background scan', () => {
  it('lists each company once, with a web address, and career pages on a known ATS as boards', () => {
    const all = sites();
    expect(all.length).toBeGreaterThan(1800);
    expect(new Set(all.map(s => s.key)).size).toBe(all.length);
    for (const s of all) expect(new URL(s.url).protocol).toMatch(/^https?:$/);
    expect(all.filter(s => !s.board).some(s => parseAtsUrl(s.url))).toBe(false);
    expect(all.find(s => s.board?.type === 'workday')?.url).toMatch(/^https:\/\/[^/]+\.wd\d+\.myworkdayjobs\.com\/\w+/);
  });

  it('reads only the chosen career pages against their robots.txt', () => {
    const listed = new Set(CAREER_PAGES.map(([, url]) => url));
    for (const url of [...READ_ANYWAY, ...READ_IN_BROWSER]) {
      expect(listed.has(url)).toBe(true);
      expect(parseAtsUrl(url)).toBeNull(); // boards are read through their API
    }
    const flagged = sites().filter(s => s.ignoreRobots);
    expect(flagged.every(s => READ_ANYWAY.has(s.url))).toBe(true);
    expect(flagged).toHaveLength(READ_ANYWAY.size);
    expect(sites().filter(s => s.inBrowser)).toHaveLength(READ_IN_BROWSER.size);
  });

  it('reads a page through the browser of the host, and follows its link to the openings once', async () => {
    const opened: string[] = [];
    const job = { externalId: '1', title: 'Frontend Developer', company: 'Acme', url: 'https://acme.dev/jobs/1' };
    const none = { companyDomain: null, location: null, remote: null, description: null, postedAt: null, salary: null };
    const ctx = {
      query: { designations: ['Frontend Developer'], skills: ['React'], country: 'in', cities: [], workModes: [] },
      browser: { fetchPage: (url: string) => (opened.push(url), Promise.resolve(`<p>${url}</p>`)) },
      scraper: {
        parsePage: ({ url }: { url: string }) =>
          Promise.resolve(
            url.endsWith('/jobs') ? { jobs: [{ ...none, ...job }], next: null } : { jobs: [], next: `${url}/jobs` },
          ),
      },
    } as unknown as SourceContext;
    const jobs = await readInBrowser(ctx, 'https://acme.dev/careers');
    expect(opened).toEqual(['https://acme.dev/careers', 'https://acme.dev/careers/jobs']);
    expect(jobs).toMatchObject([{ source: 'careers', title: 'Frontend Developer', company: 'Acme' }]);
    expect(await readInBrowser({ ...ctx, browser: undefined }, 'https://acme.dev/careers')).toEqual([]);
  });

  it('starts with what the user added, then companies they know, then local sites', () => {
    const [name, url] = CAREER_PAGES.find(([, u]) => !parseAtsUrl(u) && !new URL(u).hostname.endsWith('.in'))!;
    const all = sites({
      known: new Set([companyKey(name)]),
      boards: [{ type: 'lever', slug: 'mine', company: 'My Own Board', domain: null }],
      pages: [{ name: 'My Own Page', url: 'https://own.example/careers' }],
    });
    expect(all.slice(0, 3).map(s => s.name)).toEqual(['My Own Page', 'My Own Board', name]);
    expect(all[2]!.url).toBe(url);
    expect(all[3]!.board?.domain ?? new URL(all[3]!.url).hostname).toMatch(/\.in$/);
  });
});
