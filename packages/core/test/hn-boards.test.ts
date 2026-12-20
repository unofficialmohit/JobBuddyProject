import { describe, expect, it } from 'vitest';
import { createHttp, type FetchLike } from '@core/modules/jobs/http';
import { boardsInText, discoverHnBoards, pickHnBoards, type FoundBoard } from '@core/modules/jobs/hn-boards';

describe('boards found on Hacker News', () => {
  it('reads Lever, Greenhouse and Ashby links; a "Company | Role" header names a single board', () => {
    const one = boardsInText(
      'Acme Robotics | Senior Backend Engineer | Remote<p>Apply: <a href="https:&#x2F;&#x2F;jobs.lever.co&#x2F;acmerobotics&#x2F;0b2c7a3e-1111-2222-3333-444455556666">here</a>.',
      100,
    );
    expect(one).toEqual([
      expect.objectContaining({ type: 'lever', slug: 'acmerobotics', company: 'Acme Robotics', seenAt: 100 }),
    ]);

    const many = boardsInText(
      'We use https://boards.greenhouse.io/foo-bar and https://jobs.ashbyhq.com/bazco, also https://jobs.lever.co/embed and a Workday https://x.wd5.myworkdayjobs.com/en-US/Ext',
      5,
    );
    expect(many.map(b => [b.type, b.slug, b.company])).toEqual([
      ['greenhouse', 'foo-bar', 'Foo Bar'],
      ['ashby', 'bazco', 'Bazco'],
    ]);
  });

  it('searches HN once per host plus YC job posts, keeps one board per company, newest first', async () => {
    const urls: string[] = [];
    const fetch: FetchLike = url => {
      urls.push(url);
      const hits = url.includes('lever')
        ? [
            { created_at_i: 10, comment_text: 'old https://jobs.lever.co/zeta' },
            { created_at_i: 30, comment_text: 'Zeta Labs | Android Developer | Bengaluru https://jobs.lever.co/zeta' },
          ]
        : url.includes('tags=job&')
          ? [{ created_at_i: 20, url: 'https://jobs.ashbyhq.com/omega/7c9e6679-7425-40de-944b-e07fc1f90ae7' }]
          : [];
      return Promise.resolve(new Response(JSON.stringify({ hits })));
    };
    const found = await discoverHnBoards(createHttp({ fetch, retries: 0 }), 1_000_000);
    expect(urls).toHaveLength(5);
    expect(urls[0]).toContain('numericFilters=created_at_i>');
    expect(found.map(b => [b.slug, b.company, b.seenAt])).toEqual([
      ['zeta', 'Zeta Labs', 30],
      ['omega', 'Omega', 20],
    ]);
  });

  it('one failed search is skipped; all failing throws', async () => {
    const partly: FetchLike = url =>
      Promise.resolve(
        url.includes('ashby')
          ? new Response('down', { status: 500 })
          : new Response(JSON.stringify({ hits: [{ created_at_i: 1, comment_text: 'https://jobs.lever.co/aa' }] })),
      );
    expect((await discoverHnBoards(createHttp({ fetch: partly, retries: 0 }), 99)).map(b => b.slug)).toEqual(['aa']);
    const down: FetchLike = () => Promise.resolve(new Response('down', { status: 500 }));
    await expect(discoverHnBoards(createHttp({ fetch: down, retries: 0 }), 99)).rejects.toThrow();
  });

  it('a refresh reads the newest boards plus a daily rotating slice of the rest', () => {
    const all: FoundBoard[] = Array.from({ length: 10 }, (_, i) => ({
      type: 'lever',
      slug: `c${i}`,
      company: `C${i}`,
      domain: null,
      seenAt: 100 - i,
    }));
    expect(pickHnBoards(all.slice(0, 3), 4, 0)).toHaveLength(3);
    const day0 = pickHnBoards(all, 4, 0).map(b => b.slug);
    const day1 = pickHnBoards(all, 4, 1).map(b => b.slug);
    expect(day0.slice(0, 2)).toEqual(['c0', 'c1']);
    expect(day1.slice(0, 2)).toEqual(['c0', 'c1']);
    expect(day0.slice(2)).not.toEqual(day1.slice(2));
  });
});
