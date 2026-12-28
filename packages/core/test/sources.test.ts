import { describe, expect, it } from 'vitest';
import { parseAtsUrl, workdayHost } from '@core/modules/jobs/ats-url';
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

  it('workable: one request with descriptions, remote flag and every listed location', async () => {
    const { ctx, calls } = ctxWith(
      [
        [
          /apply\.workable\.com\/api\/v1\/widget\/accounts\/acme\?details=true$/,
          () => ({
            name: 'Acme',
            jobs: [
              {
                title: 'Frontend Engineer',
                shortcode: 'AB12CD34',
                url: 'https://apply.workable.com/j/AB12CD34',
                telecommuting: true,
                published_on: '2026-12-04',
                locations: [
                  { city: 'Dubai', region: 'Dubai', country: 'United Arab Emirates', hidden: false },
                  { city: 'Cairo', region: 'Cairo', country: 'Egypt', hidden: true },
                ],
                description: '<p>React and <b>TypeScript</b></p>',
              },
              { title: 'Sales Lead', shortcode: 'ZZ99', url: 'https://apply.workable.com/j/ZZ99' },
            ],
          }),
        ],
      ],
      { boards: [board('workable', 'acme')] },
    );
    const jobs = await adapter('workable').fetchJobs(ctx);
    expect(calls).toHaveLength(1);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      source: 'workable',
      externalId: 'AB12CD34',
      location: 'Dubai, United Arab Emirates',
      workMode: 'remote',
      url: 'https://apply.workable.com/j/AB12CD34',
      ats: { type: 'workable', slug: 'acme' },
    });
    expect(jobs[0]!.description).toContain('React and TypeScript');
    expect(jobs[0]!.postedAt).not.toBeNull();
  });

  it('pinpoint: joins the posting sections and reads a visible salary', async () => {
    const { ctx } = ctxWith(
      [
        [
          /acme\.pinpointhq\.com\/postings\.json$/,
          () => ({
            data: [
              {
                id: '196855',
                title: 'Backend Engineer',
                url: 'https://acme.pinpointhq.com/en/postings/53c2f99c-2300-4c56-9b75-5cfe3569b263',
                workplace_type: 'hybrid',
                location: { city: 'Riyadh', province: 'Riyadh', name: 'Saudi Arabia' },
                description: '<div>About Acme</div>',
                key_responsibilities_header: 'What You’ll Do',
                key_responsibilities: '<ul><li>Build APIs</li></ul>',
                skills_knowledge_expertise: '<ul><li>Node.js</li></ul>',
                compensation_visible: true,
                compensation_minimum: 20000,
                compensation_maximum: 26000,
                compensation_currency: 'SAR',
                compensation_frequency: 'month',
              },
              { id: '2', title: 'Accountant', url: 'https://acme.pinpointhq.com/en/postings/x' },
            ],
          }),
        ],
      ],
      { boards: [board('pinpoint', 'acme')] },
    );
    const jobs = await adapter('pinpoint').fetchJobs(ctx);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      source: 'pinpoint',
      location: 'Riyadh, Saudi Arabia',
      workMode: 'hybrid',
      salaryMin: 20000,
      salaryMax: 26000,
      salaryCurrency: 'SAR',
      salaryPeriod: 'month',
    });
    expect(jobs[0]!.description).toContain('What You’ll Do');
    expect(jobs[0]!.description).toContain('Node.js');
  });

  it('recruitee: offers with descriptions, salary and work mode', async () => {
    const { ctx } = ctxWith(
      [
        [
          /acme\.recruitee\.com\/api\/offers\/$/,
          () => ({
            offers: [
              {
                id: 2210,
                title: 'Frontend Engineer',
                careers_url: 'https://acme.recruitee.com/o/frontend-engineer',
                location: 'Amsterdam, Netherlands',
                hybrid: true,
                published_at: '2026-12-01 10:00:00 UTC',
                description: '<p>Build our React app</p>',
                requirements: '<ul><li>TypeScript</li></ul>',
                salary: { min: '60000', max: '80000', currency: 'EUR', period: 'year' },
              },
              { id: 2211, title: 'Office Manager', careers_url: 'https://acme.recruitee.com/o/office' },
            ],
          }),
        ],
      ],
      { boards: [board('recruitee', 'acme')] },
    );
    const jobs = await adapter('recruitee').fetchJobs(ctx);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      source: 'recruitee',
      externalId: '2210',
      location: 'Amsterdam, Netherlands',
      workMode: 'hybrid',
      url: 'https://acme.recruitee.com/o/frontend-engineer',
      salaryMin: 60000,
      salaryMax: 80000,
      salaryCurrency: 'EUR',
      ats: { type: 'recruitee', slug: 'acme' },
    });
    expect(jobs[0]!.description).toContain('TypeScript');
  });

  it('smartrecruiters: pages the list, then fetches details only for relevant titles', async () => {
    const { ctx, calls } = ctxWith(
      [
        [
          /postings\?limit=100&offset=0$/,
          () => ({
            totalFound: 2,
            content: [
              {
                id: '744000012345678',
                name: 'Senior Frontend Developer',
                releasedDate: '2026-12-10T08:00:00.000Z',
                company: { name: 'Acme Group', identifier: 'AcmeGroup' },
                location: { city: 'Berlin', country: 'de', remote: true },
              },
              { id: '744000099999999', name: 'Payroll Specialist', location: { city: 'Berlin', country: 'de' } },
            ],
          }),
        ],
        [
          /postings\/744000012345678$/,
          () => ({
            id: '744000012345678',
            postingUrl: 'https://jobs.smartrecruiters.com/AcmeGroup/744000012345678-senior-frontend-developer',
            jobAd: {
              sections: {
                jobDescription: { title: 'Job Description', text: '<p>React and design systems</p>' },
                qualifications: { title: 'Qualifications', text: '<p>5 years</p>' },
              },
            },
          }),
        ],
      ],
      { boards: [board('smartrecruiters', 'AcmeGroup')] },
    );
    const jobs = await adapter('smartrecruiters').fetchJobs(ctx);
    expect(calls.map(c => c.url)).toEqual([
      'https://api.smartrecruiters.com/v1/companies/AcmeGroup/postings?limit=100&offset=0',
      'https://api.smartrecruiters.com/v1/companies/AcmeGroup/postings/744000012345678',
    ]);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      source: 'smartrecruiters',
      company: 'Acme Group',
      location: 'Berlin, Germany',
      workMode: 'remote',
      url: 'https://jobs.smartrecruiters.com/AcmeGroup/744000012345678-senior-frontend-developer',
    });
    expect(jobs[0]!.description).toContain('React and design systems');
    expect(jobs[0]!.description).toContain('Qualifications');
  });

  it('teamtailor: reads the RSS feed with its location and remote fields', async () => {
    const rss = `<?xml version="1.0"?><rss><channel>
      <item><title>Frontend Developer</title><link>https://acme.teamtailor.com/jobs/8909987-frontend-developer</link>
        <guid>8909987</guid><pubDate>Mon, 14 Dec 2026 09:00:00 +0100</pubDate><remoteStatus>hybrid</remoteStatus>
        <description><![CDATA[<p>Vue and React</p>]]></description>
        <tt:locations><tt:location><tt:city>Stockholm</tt:city><tt:country>Sweden</tt:country></tt:location></tt:locations></item>
      <item><title>Barista</title><link>https://acme.teamtailor.com/jobs/1-barista</link><guid>1</guid></item>
    </channel></rss>`;
    const { ctx } = ctxWith([[/acme\.teamtailor\.com\/jobs\.rss$/, () => rss]], {
      boards: [board('teamtailor', 'acme')],
    });
    const jobs = await adapter('teamtailor').fetchJobs(ctx);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      source: 'teamtailor',
      externalId: '8909987',
      title: 'Frontend Developer',
      location: 'Stockholm, Sweden',
      workMode: 'hybrid',
      url: 'https://acme.teamtailor.com/jobs/8909987-frontend-developer',
      ats: { type: 'teamtailor', slug: 'acme' },
    });
    expect(jobs[0]!.description).toContain('Vue and React');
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
    // a tenant without a data centre in its address
    expect(parseAtsUrl('https://acme.myworkdayjobs.com/careers')).toEqual({
      type: 'workday',
      slug: 'acme/wd/careers',
      jobId: null,
    });
    expect(workdayHost('acme', 'wd')).toBe('acme.myworkdayjobs.com');
    expect(workdayHost('acme', 'wd5')).toBe('acme.wd5.myworkdayjobs.com');
    expect(parseAtsUrl('https://www.myworkdayjobs.com/careers')).toBeNull();
    expect(parseAtsUrl('https://apply.workable.com/acme/j/57F2073E9E/')).toEqual({
      type: 'workable',
      slug: 'acme',
      jobId: '57F2073E9E',
    });
    expect(parseAtsUrl('https://acme.workable.com/')).toEqual({ type: 'workable', slug: 'acme', jobId: null });
    expect(parseAtsUrl('https://apply.workable.com/j/57F2073E9E')).toBeNull();
    expect(parseAtsUrl('https://acme.pinpointhq.com/en/postings/53c2f99c-2300-4c56-9b75-5cfe3569b263')).toEqual({
      type: 'pinpoint',
      slug: 'acme',
      jobId: '53c2f99c-2300-4c56-9b75-5cfe3569b263',
    });
    expect(parseAtsUrl('https://acme.recruitee.com/o/frontend-engineer')).toEqual({
      type: 'recruitee',
      slug: 'acme',
      jobId: 'frontend-engineer',
    });
    expect(parseAtsUrl('https://jobs.smartrecruiters.com/AcmeGroup/744000012345678-senior-developer')).toEqual({
      type: 'smartrecruiters',
      slug: 'AcmeGroup',
      jobId: '744000012345678',
    });
    expect(parseAtsUrl('https://acme.teamtailor.com/jobs/8909987-designer')).toEqual({
      type: 'teamtailor',
      slug: 'acme',
      jobId: '8909987',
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

describe('regional job sites', () => {
  it('get on board: Latin America only, salary in USD per month, unix publish time', async () => {
    const { ctx, calls } = ctxWith(
      [
        [
          /getonbrd\.com\/api\/v0\/search\/jobs\?query=Frontend%20Developer/,
          () => ({
            data: [
              {
                id: 'frontend-developer-acme-santiago',
                links: { public_url: 'https://www.getonbrd.com/jobs/programming/frontend-developer-acme-santiago' },
                attributes: {
                  title: 'Frontend Developer',
                  description: '<p>React</p>',
                  functions: '<p>Build the app</p>',
                  remote_modality: 'fully_remote',
                  countries: ['Chile'],
                  min_salary: 2400,
                  max_salary: 2600,
                  published_at: 1797924046,
                  company: { data: { attributes: { name: 'Acme' } } },
                },
              },
            ],
          }),
        ],
      ],
      { query: { designations: ['Frontend Developer'], skills: [], country: 'cl', cities: [], workModes: ['remote'] } },
    );
    const source = adapter('getonbrd');
    expect(source.enabled(ctx)).toBe(true);
    expect(source.enabled({ ...ctx, query: { ...ctx.query, country: 'in', workModes: ['office'] } })).toBe(false);
    const jobs = await source.fetchJobs(ctx);
    expect(calls).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      source: 'getonbrd',
      company: 'Acme',
      location: 'Chile',
      workMode: 'remote',
      salaryMin: 2400,
      salaryMax: 2600,
      salaryCurrency: 'USD',
      salaryPeriod: 'month',
    });
    expect(jobs[0]!.postedAt?.getUTCFullYear()).toBe(2026);
    expect(jobs[0]!.description).toContain('Build the app');
  });

  it('mycareersfuture: Singapore only, hides a hidden salary', async () => {
    const { ctx } = ctxWith(
      [
        [
          /api\.mycareersfuture\.gov\.sg\/v2\/jobs\?search=Frontend%20Developer/,
          () => ({
            results: [
              {
                uuid: 'abc123',
                title: 'Frontend Developer',
                description: '<p>Angular and React</p>',
                postedCompany: { name: 'Agency Pte Ltd' },
                hiringCompany: { name: 'Acme Pte Ltd' },
                address: { districts: [{ location: 'Raffles Place' }] },
                salary: { minimum: 5000, maximum: 7000, type: { salaryType: 'Monthly' } },
                metadata: {
                  jobDetailsUrl: 'https://www.mycareersfuture.gov.sg/job/it/frontend-developer-abc123',
                  newPostingDate: '2026-12-20',
                },
              },
              {
                uuid: 'def456',
                title: 'Backend Developer',
                postedCompany: { name: 'Globex Pte Ltd' },
                salary: { minimum: 1, maximum: 2 },
                metadata: { isHideSalary: true },
              },
            ],
          }),
        ],
      ],
      { query: { designations: ['Frontend Developer'], skills: [], country: 'SG', cities: [], workModes: ['office'] } },
    );
    const source = adapter('mycareersfuture');
    expect(source.enabled(ctx)).toBe(true);
    const jobs = await source.fetchJobs(ctx);
    expect(jobs).toHaveLength(2);
    expect(jobs[0]).toMatchObject({
      company: 'Acme Pte Ltd',
      location: 'Raffles Place, Singapore',
      url: 'https://www.mycareersfuture.gov.sg/job/it/frontend-developer-abc123',
      salaryMin: 5000,
      salaryCurrency: 'SGD',
    });
    expect(jobs[1]!.salaryMin).toBeNull();
  });

  it('elsewhere, a user who wants remote work gets their remote jobs: the sites are asked for those', async () => {
    const { ctx, calls } = ctxWith(
      [
        [/getonbrd\.com/, () => ({ data: [] })],
        [/mycareersfuture/, () => ({ results: [] })],
        [/adzuna/, () => ({ results: [] })],
      ],
      { keys: { adzuna: { appId: 'id', appKey: 'key' } } },
    );
    const abroad = { ...ctx, query: { ...ctx.query, country: 'ke' } };
    for (const name of ['getonbrd', 'mycareersfuture', 'adzuna']) {
      expect(adapter(name).enabled(abroad)).toBe(true);
      expect(adapter(name).enabled({ ...abroad, query: { ...abroad.query, workModes: ['hybrid'] } })).toBe(false);
      await adapter(name).fetchJobs(abroad);
    }
    expect(calls.map(c => c.url)).toEqual([
      expect.stringContaining('&remote=true'),
      expect.stringContaining('search=Frontend%20Developer%20remote'),
      expect.stringMatching(/jobs\/us\/search\/1\?.*what=Frontend\+Developer\+remote/),
    ]);
  });

  it('worker sites run in their countries, and elsewhere only for remote work', () => {
    const { ctx: remote } = ctxWith([], { scraper: {} as SourceContext['scraper'] });
    const ctx: SourceContext = { ...remote, query: { ...remote.query, workModes: ['office', 'hybrid'] } };
    expect(adapter('builtin').enabled(remote)).toBe(true);
    expect(adapter('builtin').enabled({ ...remote, scraper: null })).toBe(false);
    expect(adapter('builtin').enabled(ctx)).toBe(false);
    expect(adapter('jobberman').enabled({ ...ctx, query: { ...ctx.query, country: 'gh' } })).toBe(true);
    expect(adapter('jobbank').enabled({ ...ctx, query: { ...ctx.query, country: 'ca' } })).toBe(true);
    expect(adapter('jobbank').enabled({ ...ctx, scraper: null, query: { ...ctx.query, country: 'ca' } })).toBe(false);
  });
});
