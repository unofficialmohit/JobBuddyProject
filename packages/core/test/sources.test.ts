import { describe, expect, it } from 'vitest';
import { parseAtsUrl } from '@core/modules/jobs/ats-url';
import { createHttp, type FetchLike } from '@core/modules/jobs/http';
import { findJobPosting, importJob } from '@core/modules/jobs/import';
import { workdayCountryFacet } from '@core/modules/jobs/sources/ats';
import { parseRssItems, relativePosted } from '@core/modules/jobs/sources/common';
import { parseHnHeader } from '@core/modules/jobs/sources/feeds';
import { JOB_SOURCE_ADAPTERS } from '@core/modules/jobs/sources';
import type { Board, SourceContext } from '@core/modules/jobs/types';

type Handler = (url: string, init?: RequestInit) => unknown;
type Call = { url: string; init?: RequestInit };

/** Fixture fetch: the first matching route answers; anything else is a 404. Records every call. */
function fakeFetch(routes: [RegExp, Handler][]): { fetch: FetchLike; calls: Call[] } {
  const calls: Call[] = [];
  const respond = (url: string, init?: RequestInit): Response => {
    calls.push({ url, init });
    for (const [re, handler] of routes) {
      if (re.test(url)) {
        const body = handler(url, init);
        if (body instanceof Response) return body;
        return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: 200 });
      }
    }
    return new Response('not found', { status: 404 });
  };
  const fetch: FetchLike = (url, init) => Promise.resolve(respond(url, init));
  return { fetch, calls };
}

const RELEVANT = /engineer|developer/i;

function ctxWith(routes: [RegExp, Handler][], over: Partial<SourceContext> = {}) {
  const { fetch, calls } = fakeFetch(routes);
  const logs: string[] = [];
  const ctx: SourceContext = {
    http: createHttp({ fetch, retries: 0 }),
    query: {
      designations: ['Frontend Developer'],
      skills: ['react'],
      country: 'in',
      cities: ['Bengaluru'],
      workModes: ['remote'],
    },
    boards: [],
    scraper: null,
    careerPages: [],
    relevant: t => RELEVANT.test(t),
    keys: {},
    log: m => logs.push(m),
    ...over,
  };
  return { ctx, calls, logs };
}

const adapter = (name: string) => JOB_SOURCE_ADAPTERS.find(a => a.name === name)!;
const board = (type: Board['type'], slug: string, company = 'Acme'): Board => ({
  type,
  slug,
  company,
  domain: 'acme.com',
});

describe('ATS boards', () => {
  it('greenhouse: light list, details only for relevant titles, work-mode-only location gets offices', async () => {
    const { ctx, calls } = ctxWith(
      [
        [
          /boards-api\.greenhouse\.io\/v1\/boards\/acme\/jobs$/,
          () => ({
            jobs: [
              {
                id: 1,
                title: 'Frontend Engineer',
                absolute_url: 'https://job-boards.greenhouse.io/acme/jobs/1',
                location: { name: 'Remote' },
              },
              {
                id: 2,
                title: 'Account Executive',
                absolute_url: 'https://job-boards.greenhouse.io/acme/jobs/2',
                location: { name: 'Pune' },
              },
            ],
          }),
        ],
        [
          /\/jobs\/1$/,
          () => ({
            id: 1,
            title: 'Frontend Engineer',
            absolute_url: 'https://job-boards.greenhouse.io/acme/jobs/1?gh_src=abc',
            location: { name: 'Remote' },
            offices: [{ name: 'Bengaluru' }],
            content: '&lt;p&gt;React and TypeScript. CTC: ₹20-30 LPA&lt;/p&gt;',
            first_published: '2026-12-10T10:00:00Z',
          }),
        ],
      ],
      { boards: [board('greenhouse', 'acme')] },
    );
    const jobs = await adapter('greenhouse').fetchJobs(ctx);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      source: 'greenhouse',
      externalId: '1',
      title: 'Frontend Engineer',
      location: 'Remote, Bengaluru',
      workMode: 'remote',
      url: 'https://job-boards.greenhouse.io/acme/jobs/1',
      salaryMin: 2_000_000,
      salaryMax: 3_000_000,
      salaryCurrency: 'INR',
      ats: { type: 'greenhouse', slug: 'acme' },
    });
    expect(jobs[0]!.description).toBe('React and TypeScript. CTC: ₹20-30 LPA');
    expect(calls.some(c => c.url.endsWith('/jobs/2'))).toBe(false);
  });

  it('lever: falls back to the EU host, maps salary range and workplace type', async () => {
    const { ctx } = ctxWith(
      [
        [/api\.lever\.co/, () => new Response('', { status: 404 })],
        [
          /api\.eu\.lever\.co\/v0\/postings\/acme/,
          () => [
            {
              id: 'a1',
              text: 'Senior Frontend Engineer',
              hostedUrl: 'https://jobs.eu.lever.co/acme/a1',
              createdAt: 1_765_000_000_000,
              workplaceType: 'hybrid',
              categories: { location: 'Bengaluru', allLocations: ['Bengaluru', 'Pune'] },
              descriptionPlain: 'Build things.',
              lists: [{ text: 'Requirements', content: '<li>React</li>' }],
              salaryRange: { min: 150000, max: 250000, currency: 'INR', interval: 'per-month-salary' },
            },
          ],
        ],
      ],
      { boards: [board('lever', 'acme')] },
    );
    const [job] = await adapter('lever').fetchJobs(ctx);
    expect(job).toMatchObject({
      location: 'Bengaluru; Pune',
      workMode: 'hybrid',
      salaryMin: 150000,
      salaryMax: 250000,
      salaryPeriod: 'month',
    });
    expect(job!.description).toContain('Requirements\n• React');
  });

  it('ashby: skips unlisted jobs, picks the widest salary range', async () => {
    const { ctx } = ctxWith(
      [
        [
          /api\.ashbyhq\.com\/posting-api\/job-board\/acme/,
          () => ({
            jobs: [
              {
                id: 'x1',
                title: 'Software Engineer',
                jobUrl: 'https://jobs.ashbyhq.com/acme/x1',
                location: 'Remote - India',
                workplaceType: 'Remote',
                publishedAt: '2026-12-15T00:00:00Z',
                descriptionPlain: 'TypeScript',
                compensation: {
                  compensationTiers: [
                    {
                      components: [
                        {
                          compensationType: 'Salary',
                          interval: '1 YEAR',
                          currencyCode: 'USD',
                          minValue: 90000,
                          maxValue: 120000,
                        },
                      ],
                    },
                    {
                      components: [
                        {
                          compensationType: 'Salary',
                          interval: '1 YEAR',
                          currencyCode: 'USD',
                          minValue: 110000,
                          maxValue: 140000,
                        },
                      ],
                    },
                    { components: [{ compensationType: 'EquityPercentage', minValue: 0.1, maxValue: 0.2 }] },
                  ],
                },
              },
              { id: 'x2', title: 'Software Engineer II', jobUrl: 'https://jobs.ashbyhq.com/acme/x2', isListed: false },
            ],
          }),
        ],
      ],
      { boards: [board('ashby', 'acme')] },
    );
    const jobs = await adapter('ashby').fetchJobs(ctx);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ workMode: 'remote', salaryMin: 90000, salaryMax: 140000, salaryCurrency: 'USD' });
  });

  it('workday: filters to the user country facet and fetches details for relevant titles', async () => {
    const posts: unknown[] = [];
    const { ctx } = ctxWith(
      [
        [
          /\/wday\/cxs\/acme_corp\/External\/jobs$/,
          (_u, init) => {
            const body = JSON.parse(init?.body as string) as { limit: number };
            posts.push(body);
            if (body.limit === 1) {
              return {
                jobPostings: [],
                facets: [
                  {
                    facetParameter: 'locationMainGroup',
                    values: [
                      {
                        facetParameter: 'locationCountry',
                        values: [
                          { descriptor: 'Germany', id: 'de1' },
                          { descriptor: 'India', id: 'in1' },
                        ],
                      },
                    ],
                  },
                ],
              };
            }
            return {
              jobPostings: [
                {
                  title: 'Frontend Developer',
                  externalPath: '/job/Pune/Frontend-Developer_R1',
                  locationsText: 'Pune',
                  postedOn: 'Posted 3 Days Ago',
                },
                { title: 'Finance Analyst', externalPath: '/job/Pune/Finance_R2', locationsText: 'Pune' },
              ],
            };
          },
        ],
        [
          /\/job\/Pune\/Frontend-Developer_R1$/,
          () => ({
            jobPostingInfo: {
              title: 'Frontend Developer',
              jobDescription: '<p>React</p>',
              location: 'Pune, India',
              jobReqId: 'R1',
              remoteType: 'Hybrid',
            },
            hiringOrganization: { name: 'Acme Corp India' },
          }),
        ],
      ],
      { boards: [board('workday', 'acme-corp/wd5/External')] },
    );
    const jobs = await adapter('workday').fetchJobs(ctx);
    expect(posts[1]).toMatchObject({ appliedFacets: { locationCountry: ['in1'] }, searchText: 'Frontend Developer' });
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      externalId: 'R1',
      company: 'Acme Corp India',
      location: 'Pune, India',
      workMode: 'hybrid',
      url: 'https://acme-corp.wd5.myworkdayjobs.com/External/job/Pune/Frontend-Developer_R1',
    });
  });

  it('a failing board is logged and skipped, not thrown', async () => {
    const { ctx, logs } = ctxWith([], { boards: [board('greenhouse', 'gone')] });
    await expect(adapter('greenhouse').fetchJobs(ctx)).resolves.toEqual([]);
    expect(logs[0]).toMatch(/greenhouse\/gone: HTTP 404/);
  });
});

describe('feeds', () => {
  it('remote boards map title, company, location and salary', async () => {
    const { ctx } = ctxWith([
      [
        /remotive\.com/,
        () => ({
          jobs: [
            {
              id: 7,
              url: 'https://remotive.com/remote-jobs/software-dev/fe-7',
              title: 'Frontend Developer',
              company_name: 'Remo',
              candidate_required_location: 'India',
              salary: '$40k - $60k',
              publication_date: '2026-12-18T10:00:00',
              description: '<p>React</p>',
            },
            { id: 8, url: 'https://remotive.com/x', title: 'Sales Lead', company_name: 'Remo' },
          ],
        }),
      ],
      [
        /remoteok\.com\/api/,
        () => [
          { legal: 'API terms' },
          {
            id: '9',
            position: 'React Developer',
            company: 'OK Co',
            location: '',
            description: 'Build the worldâ\u0080\u0099s best app',
            url: 'https://remoteOK.com/remote-jobs/9',
            epoch: 1_766_000_000,
            salary_min: 50000,
            salary_max: 70000,
          },
        ],
      ],
    ]);
    const [remotive] = await adapter('remotive').fetchJobs(ctx);
    expect(remotive).toMatchObject({
      company: 'Remo',
      location: 'India',
      workMode: 'remote',
      salaryMin: 40000,
      salaryMax: 60000,
      salaryCurrency: 'USD',
    });
    const [ok] = await adapter('remoteok').fetchJobs(ctx);
    expect(ok).toMatchObject({ location: 'Worldwide', salaryMin: 50000, url: 'https://remoteok.com/remote-jobs/9' });
    expect(ok!.description).toBe('Build the world’s best app');
  });

  it('jobicy, himalayas and arbeitnow use their own salary periods and remote flags', async () => {
    const { ctx } = ctxWith([
      [
        /jobicy\.com/,
        () => ({
          jobs: [
            {
              id: 1,
              url: 'https://jobicy.com/jobs/1-fe',
              jobTitle: 'Frontend Engineer',
              companyName: 'J',
              jobGeo: 'APAC',
              pubDate: '2026-12-18 10:00:00',
              jobDescription: 'x',
              annualSalaryMin: 4000,
              annualSalaryMax: 6000,
              salaryCurrency: 'USD',
              salaryPeriod: 'monthly',
            },
          ],
        }),
      ],
      [
        /himalayas\.app/,
        (u: string) =>
          u.includes('offset=0')
            ? {
                jobs: [
                  {
                    guid: 'https://himalayas.app/companies/h/jobs/fe',
                    title: 'Frontend Developer',
                    companyName: 'H',
                    locationRestrictions: [],
                    pubDate: 1_766_000_000,
                    minSalary: 40,
                    maxSalary: 60,
                    currency: 'USD',
                    salaryPeriod: 'hourly',
                  },
                ],
              }
            : { jobs: [] },
      ],
      [
        /arbeitnow\.com/,
        (u: string) =>
          u.endsWith('page=1')
            ? {
                data: [
                  {
                    slug: 'a-1',
                    company_name: 'A',
                    title: 'Backend Developer',
                    remote: true,
                    url: 'https://www.arbeitnow.com/jobs/a-1',
                    location: 'Berlin',
                    created_at: 1_766_000_000,
                  },
                ],
              }
            : { data: [] },
      ],
    ]);
    expect((await adapter('jobicy').fetchJobs(ctx))[0]).toMatchObject({
      location: 'APAC',
      salaryMin: 4000,
      salaryPeriod: 'month',
    });
    expect((await adapter('himalayas').fetchJobs(ctx))[0]).toMatchObject({
      location: 'Worldwide',
      salaryMin: 83200,
      salaryMax: 124800,
      salaryPeriod: 'year',
    });
    expect((await adapter('arbeitnow').fetchJobs(ctx))[0]).toMatchObject({ location: 'Berlin', workMode: 'remote' });
  });

  it('we work remotely RSS: "Company: Role" titles, CDATA descriptions', async () => {
    const rss = `<?xml version="1.0"?><rss><channel>
      <item><title>Acme: Senior Frontend Engineer</title><region>Anywhere in the World</region>
        <link>https://weworkremotely.com/remote-jobs/acme-senior-frontend-engineer</link>
        <pubDate>Wed, 17 Dec 2026 10:00:00 +0000</pubDate><guid>wwr-1</guid>
        <description><![CDATA[<p>React &amp; TypeScript</p>]]></description></item>
      <item><title>Beta: Head of Sales</title><link>https://weworkremotely.com/remote-jobs/beta</link></item>
    </channel></rss>`;
    const { ctx } = ctxWith([[/weworkremotely\.com\/categories\/remote-full-stack/, () => rss]]);
    const jobs = await adapter('weworkremotely').fetchJobs(ctx);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      company: 'Acme',
      title: 'Senior Frontend Engineer',
      description: 'React & TypeScript',
      workMode: 'remote',
    });
    expect(parseRssItems(rss)[1]).toMatchObject({ title: 'Beta: Head of Sales' });
  });

  it('hacker news: latest "Who is hiring" thread, header parsed by content', async () => {
    const { ctx } = ctxWith([
      [/search_by_date/, () => ({ hits: [{ objectID: '100', title: 'Ask HN: Who is hiring? (December 2026)' }] })],
      [
        /items\/100/,
        () => ({
          id: 100,
          children: [
            {
              id: 101,
              created_at: '2026-12-01T16:00:00Z',
              text: 'Acme (YC W20) | Senior Frontend Engineer | Bengaluru, India | Hybrid | ₹40-60 LPA<p>We use React. Apply: https:&#x2F;&#x2F;acme.dev&#x2F;jobs.',
            },
            { id: 102, deleted: true },
            { id: 103, text: 'Just a comment without pipes' },
          ],
        }),
      ],
    ]);
    const jobs = await adapter('hackernews').fetchJobs(ctx);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      externalId: '101',
      company: 'Acme',
      title: 'Senior Frontend Engineer',
      location: 'Bengaluru, India',
      workMode: 'hybrid',
      url: 'https://acme.dev/jobs',
      salaryMin: 4_000_000,
    });
    expect(parseHnHeader('Beta | REMOTE | Backend Engineer, Data Engineer | $150k')).toEqual({
      company: 'Beta',
      title: 'Backend Engineer, Data Engineer',
      location: 'REMOTE',
    });
  });

  it('adzuna: needs keys, drops predicted salary, uses the stable details URL', async () => {
    const { ctx, calls } = ctxWith(
      [
        [
          /api\.adzuna\.com\/v1\/api\/jobs\/in\/search\/1/,
          () => ({
            results: [
              {
                id: '555',
                title: '<strong>Frontend</strong> Developer',
                redirect_url: 'https://www.adzuna.in/land/ad/555?se=volatile&v=1',
                company: { display_name: 'Zed' },
                location: { display_name: 'Bangalore, Karnataka' },
                salary_min: 900000,
                salary_max: 900000,
                salary_is_predicted: '1',
                created: '2026-12-18T00:00:00Z',
                description: 'React role',
              },
            ],
          }),
        ],
      ],
      { keys: { adzuna: { appId: 'id', appKey: 'key' } } },
    );
    expect(adapter('adzuna').enabled({ ...ctx, keys: {} })).toBe(false);
    const [job] = await adapter('adzuna').fetchJobs(ctx);
    expect(job).toMatchObject({
      title: 'Frontend Developer',
      url: 'https://www.adzuna.in/jobs/details/555',
      salaryMin: null,
    });
    expect(calls[0]!.url).toContain('what=Frontend+Developer');
  });
});

describe('links and import', () => {
  it('recognises ATS links', () => {
    expect(parseAtsUrl('https://job-boards.greenhouse.io/acme/jobs/4012345')).toEqual({
      type: 'greenhouse',
      slug: 'acme',
      jobId: '4012345',
    });
    expect(parseAtsUrl('https://boards.greenhouse.io/embed/job_board?for=acme')).toEqual({
      type: 'greenhouse',
      slug: 'acme',
      jobId: null,
    });
    expect(parseAtsUrl('https://jobs.lever.co/acme/0a1b2c3d-1111-2222-3333-444455556666/apply')).toMatchObject({
      type: 'lever',
      jobId: '0a1b2c3d-1111-2222-3333-444455556666',
    });
    expect(parseAtsUrl('https://jobs.ashbyhq.com/acme')).toEqual({ type: 'ashby', slug: 'acme', jobId: null });
    expect(parseAtsUrl('https://acme.wd5.myworkdayjobs.com/en-US/External/job/Pune/Engineer_R123')).toEqual({
      type: 'workday',
      slug: 'acme/wd5/External',
      jobId: '/job/Pune/Engineer_R123',
    });
    expect(parseAtsUrl('https://example.com/careers')).toBeNull();
    expect(parseAtsUrl('not a url')).toBeNull();
  });

  it('finds JSON-LD JobPosting inside @graph', () => {
    const html = `<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization"},{"@type":"JobPosting","title":"Engineer"}]}</script>`;
    expect(findJobPosting(html)).toMatchObject({ title: 'Engineer' });
    expect(findJobPosting('<script type="application/ld+json">{broken</script>')).toBeNull();
  });

  it('workday facet lookup and relative dates', () => {
    expect(
      workdayCountryFacet([{ facetParameter: 'locationHierarchy1', descriptor: 'India', id: 'x' }], 'india'),
    ).toBeNull(); // leaf without group
    expect(
      workdayCountryFacet(
        [
          {
            facetParameter: 'g',
            values: [{ facetParameter: 'locationHierarchy1', values: [{ descriptor: 'India', id: 'x' }] }],
          },
        ],
        'india',
      ),
    ).toEqual({
      locationHierarchy1: ['x'],
    });
    const now = new Date('2026-12-19T00:00:00Z');
    expect(relativePosted('Posted Yesterday', now)?.toISOString()).toBe('2026-12-18T00:00:00.000Z');
    expect(relativePosted('Posted 30+ Days Ago', now)).toBeNull();
  });

  it('imports a posting from its ATS API, then from JSON-LD, then from pasted text', async () => {
    const { fetch } = fakeFetch([
      [
        /boards-api\.greenhouse\.io\/v1\/boards\/acme-labs\/jobs\/42$/,
        () => ({
          id: 42,
          title: 'Frontend Engineer',
          absolute_url: 'https://job-boards.greenhouse.io/acme-labs/jobs/42',
          content: 'React',
        }),
      ],
      [
        /careers\.beta\.dev\/jobs\/7/,
        () =>
          `<html><head><script type="application/ld+json">${JSON.stringify({
            '@type': 'JobPosting',
            title: 'React Native Developer',
            hiringOrganization: { name: 'Beta' },
            jobLocation: { address: { addressLocality: 'Pune', addressCountry: 'IN' } },
            description: '<p>Mobile apps</p>',
            datePosted: '2026-12-10',
            baseSalary: { currency: 'INR', value: { minValue: 1200000, maxValue: 1800000, unitText: 'YEAR' } },
          })}</script></head></html>`,
      ],
    ]);
    const http = createHttp({ fetch, retries: 0 });

    const ats = await importJob(http, { url: 'https://job-boards.greenhouse.io/acme-labs/jobs/42' });
    expect(ats).toMatchObject({
      source: 'greenhouse',
      externalId: '42',
      company: 'Acme Labs',
      ats: { type: 'greenhouse', slug: 'acme-labs' },
    });

    const ld = await importJob(http, { url: 'https://careers.beta.dev/jobs/7' });
    expect(ld).toMatchObject({
      source: 'manual',
      company: 'Beta',
      location: 'Pune, IN',
      salaryMin: 1200000,
      description: 'Mobile apps',
    });

    const text = await importJob(http, {
      text: 'Frontend Developer\nWe need React and TypeScript, 2+ years of experience.',
      company: 'Gamma',
    });
    expect(text).toMatchObject({ source: 'manual', title: 'Frontend Developer', company: 'Gamma' });

    await expect(importJob(http, { url: 'https://nothing.example/job' })).rejects.toMatchObject({
      code: 'IMPORT_FAILED',
    });
  });
});

describe('more job boards', () => {
  it('jooble: needs a key, one POST per designation and page, salary kept', async () => {
    const { ctx, calls } = ctxWith(
      [
        [
          /jooble\.org\/api\/secret-key/,
          () => ({
            totalCount: 2,
            jobs: [
              {
                id: 777,
                title: 'React <b>Developer</b>',
                location: 'Bengaluru',
                snippet: 'Work on &nbsp;React apps',
                salary: '₹20,00,000 - ₹30,00,000 per year',
                source: 'example.com',
                type: 'Full-time',
                link: 'https://jooble.org/desc/777',
                company: 'Initech',
                updated: '2026-12-17T08:00:00.0000000',
              },
              { id: 778, title: 'Sales Manager', link: 'https://jooble.org/desc/778', company: 'Initech' },
            ],
          }),
        ],
      ],
      { keys: { jooble: { apiKey: 'secret-key' } } },
    );
    expect(adapter('jooble').enabled({ ...ctx, keys: {} })).toBe(false);
    expect(adapter('jooble').enabled(ctx)).toBe(true);
    const jobs = await adapter('jooble').fetchJobs(ctx);
    expect(jobs.length).toBeGreaterThanOrEqual(1);
    expect(jobs[0]).toMatchObject({
      source: 'jooble',
      externalId: '777',
      company: 'Initech',
      title: 'React Developer',
      location: 'Bengaluru',
    });
    expect(jobs[0]!.description).toContain('Salary: ₹20,00,000');
    expect(calls[0]!.init!.method).toBe('POST');
    expect(JSON.parse(calls[0]!.init!.body as string)).toMatchObject({
      keywords: 'Frontend Developer',
      location: 'Bengaluru',
      page: 1,
    });
  });

  it('findwork: needs a key, sends the token header, filters remote when only remote is wanted', async () => {
    const { ctx, calls } = ctxWith(
      [
        [
          /findwork\.dev\/api\/jobs\//,
          () => ({
            count: 2,
            next: null,
            results: [
              {
                id: 31,
                role: 'Frontend Engineer',
                company_name: 'Wonka',
                location: 'Berlin',
                remote: true,
                url: 'https://findwork.dev/31/frontend-engineer',
                text: '<p>React and TypeScript</p>',
                date_posted: '2026-12-18T07:00:00Z',
                keywords: ['react'],
                employment_type: 'full time',
              },
              { id: 32, role: 'Recruiter', company_name: 'Wonka', url: 'https://findwork.dev/32/recruiter' },
            ],
          }),
        ],
      ],
      { keys: { findwork: { apiKey: 'fw-key' } } },
    );
    expect(adapter('findwork').enabled({ ...ctx, keys: {} })).toBe(false);
    const jobs = await adapter('findwork').fetchJobs(ctx);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      source: 'findwork',
      externalId: '31',
      company: 'Wonka',
      location: 'Berlin',
      workMode: 'remote',
    });
    expect((calls[0]!.init!.headers as Record<string, string>).authorization).toBe('Token fw-key');
    expect(calls[0]!.url).toContain('search=Frontend+Developer');
    expect(calls[0]!.url).toContain('remote=true');
    expect(calls[0]!.url).toContain('sort_by=relevance');
  });
});
