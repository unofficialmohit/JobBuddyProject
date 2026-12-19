import { describe, expect, it } from 'vitest';
import { CAREER_PAGES } from '@core/modules/jobs/career-pages-data';
import { MAX_CATALOG_BOARDS, MAX_CATALOG_PAGES, pickCareerTargets } from '@core/modules/jobs/career-pages';
import { companyKey } from '@core/modules/jobs/text';

const pick = (over: Partial<Parameters<typeof pickCareerTargets>[0]> = {}) =>
  pickCareerTargets({ known: new Set(), country: 'in', cities: [], day: 0, ...over });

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

  it('turns career pages on a known ATS into company boards, the rest stay plain pages', () => {
    const { boards, pages } = pick();
    expect(boards.length).toBeGreaterThan(0);
    expect(boards.every(b => ['greenhouse', 'lever', 'ashby', 'workday'].includes(b.type) && b.slug)).toBe(true);
    expect(pages.some(p => /lever\.co|myworkdayjobs\.com/.test(p))).toBe(false);
  });

  it('never exceeds the caps', () => {
    for (let day = 0; day < 5; day++) {
      const { boards, pages } = pick({ day });
      expect(boards.length).toBeLessThanOrEqual(MAX_CATALOG_BOARDS);
      expect(pages).toHaveLength(MAX_CATALOG_PAGES);
    }
  });

  it('rotates through the list day by day and is stable within a day', () => {
    expect(pick({ day: 10 }).pages).toEqual(pick({ day: 10 }).pages);
    const seen = new Set<string>();
    for (let day = 0; day < Math.ceil(CAREER_PAGES.length / (MAX_CATALOG_PAGES / 2)) + 2; day++) {
      for (const p of pick({ day }).pages) seen.add(p);
    }
    expect(seen.size).toBeGreaterThan(CAREER_PAGES.length * 0.9);
  });

  it('puts companies the user already knows first, then local sites', () => {
    const [name, url] = CAREER_PAGES.find(
      ([, u]) => !/lever\.co|myworkdayjobs/.test(u) && !new URL(u).hostname.endsWith('.in'),
    )!;
    const known = pick({ known: new Set([companyKey(name)]), day: 7 });
    expect(known.pages[0]).toBe(url);
    const local = pick({ country: 'in', day: 3 });
    expect(local.pages.filter(p => new URL(p).hostname.endsWith('.in')).length).toBeGreaterThan(0);
  });
});
