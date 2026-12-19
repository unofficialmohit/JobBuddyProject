import { describe, expect, it } from 'vitest';
import { contactsFromCsv, parseCsv } from '@core/modules/contacts/csv';
import { contactRank, extractEmails, inboxConfidence, personConfidence } from '@core/modules/contacts/emails';
import { apollo, getprospect, hunter, snov, tomba } from '@core/modules/contacts/providers';
import { crawlSite, guessDomain, parseRobots, registrableDomain, robotsAllows } from '@core/modules/contacts/website';
import { createHttp, type FetchLike } from '@core/modules/jobs/http';

type Call = { url: string; init?: RequestInit };
function fake(routes: [RegExp, (url: string, init?: RequestInit) => unknown][]) {
  const calls: Call[] = [];
  const respond = (url: string, init?: RequestInit): Response => {
    calls.push({ url, init });
    for (const [re, h] of routes) {
      if (re.test(url)) {
        const body = h(url, init);
        return body instanceof Response ? body : new Response(typeof body === 'string' ? body : JSON.stringify(body));
      }
    }
    return new Response('', { status: 404 });
  };
  const fetch: FetchLike = (url, init) => Promise.resolve(respond(url, init));
  return { http: createHttp({ fetch, retries: 0 }), calls };
}
const noSleep = () => Promise.resolve();
const ctx = (http: ReturnType<typeof createHttp>) => ({ http, sleep: noSleep });

describe('emails', () => {
  it('extracts, deobfuscates and filters', () => {
    const text = `Apply at careers@acme.dev or Priya.Sharma@acme.dev. Old: jobs [at] acme [dot] dev.
      <a href="mailto:hr%40acme.dev">HR</a> noreply@acme.dev support@acme.dev logo@2x.png you@example.com`;
    expect(extractEmails(text).sort()).toEqual([
      'careers@acme.dev',
      'hr@acme.dev',
      'jobs@acme.dev',
      'priya.sharma@acme.dev',
    ]);
  });

  it('rates inboxes and people', () => {
    expect(inboxConfidence('careers@acme.dev', false)).toBe('medium');
    expect(inboxConfidence('hello@acme.dev', false)).toBe('low');
    expect(inboxConfidence('anything@acme.dev', true)).toBe('high');
    expect(personConfidence(95, 'Senior Technical Recruiter', true)).toBe('high');
    expect(personConfidence(60, 'Head of Engineering', false)).toBe('medium');
    expect(personConfidence(60, 'Account Executive', false)).toBe('low');
    const ranked = [
      { email: 'cto@a.dev', role: 'CTO', confidence: 'medium' as const },
      { email: 'careers@a.dev', role: null, confidence: 'medium' as const },
      { email: 'r@a.dev', role: 'Recruiter', confidence: 'high' as const },
    ].sort((a, b) => contactRank(a) - contactRank(b));
    expect(ranked.map(r => r.email)).toEqual(['r@a.dev', 'careers@a.dev', 'cto@a.dev']);
  });
});

describe('website', () => {
  it('guesses the company domain, ignoring job boards and free mail', () => {
    expect(registrableDomain('careers.in.acme.co.in')).toBe('acme.co.in');
    expect(
      guessDomain(
        'Acme Technologies Pvt Ltd',
        'Apply https://jobs.lever.co/acme or see https://www.acme.io/about. Mail x@gmail.com',
        'https://jobs.lever.co/acme/1',
      ),
    ).toBe('acme.io');
    expect(guessDomain('Acme', 'Write to hiring@acmehq.com', 'https://remotive.com/x')).toBe('acmehq.com');
    expect(guessDomain('Acme', 'no links', 'https://job-boards.greenhouse.io/acme/jobs/1')).toBeNull();
  });

  it('follows robots.txt: our group first, longest rule wins', () => {
    const rules = parseRobots(
      'User-agent: *\nDisallow: /\n\nUser-agent: JobBuddy\nDisallow: /about\nAllow: /about/team\n',
    );
    expect(robotsAllows(rules, '/careers')).toBe(true);
    expect(robotsAllows(rules, '/about')).toBe(false);
    expect(robotsAllows(rules, '/about/team')).toBe(true);
    expect(robotsAllows(parseRobots('User-agent: *\nDisallow: /'), '/careers')).toBe(false);
  });

  it('crawls a few pages, keeps only own-domain emails, skips disallowed pages', async () => {
    const { http, calls } = fake([
      [/robots\.txt$/, () => 'User-agent: *\nDisallow: /about'],
      [/acme\.dev\/careers$/, () => '<p>Write to careers@acme.dev or careers@other.com</p>'],
      [/acme\.dev\/contact$/, () => '<p>hello@acme.dev, privacy@acme.dev</p>'],
      [/acme\.dev\/about$/, () => 'ceo@acme.dev'],
    ]);
    const waits: number[] = [];
    const found = await crawlSite(http, 'acme.dev', ms => (waits.push(ms), Promise.resolve()));
    expect(found.map(f => [f.email, f.confidence])).toEqual([
      ['careers@acme.dev', 'medium'],
      ['hello@acme.dev', 'low'],
    ]);
    expect(calls.some(c => c.url.endsWith('/about'))).toBe(false);
    expect(waits.every(ms => ms >= 1000)).toBe(true); // one request per second
  });
});

describe('finder services', () => {
  it('hunter: header key, domain from company name, verified recruiter is high', async () => {
    const { http, calls } = fake([
      [
        /api\.hunter\.io\/v2\/domain-search/,
        () => ({
          data: {
            domain: 'acme.dev',
            emails: [
              {
                value: 'Riya@acme.dev',
                type: 'personal',
                confidence: 96,
                first_name: 'Riya',
                last_name: 'K',
                position: 'Talent Acquisition',
                verification: { status: 'valid' },
              },
              { value: 'careers@acme.dev', type: 'generic', confidence: 80 },
            ],
          },
        }),
      ],
    ]);
    const r = await hunter(ctx(http), { apiKey: 'k' }, null, 'Acme');
    expect(calls[0]!.url).toContain('company=Acme');
    expect((calls[0]!.init!.headers as Record<string, string>)['x-api-key']).toBe('k');
    expect(r.domain).toBe('acme.dev');
    expect(r.emails).toEqual([
      {
        email: 'riya@acme.dev',
        name: 'Riya K',
        role: 'Talent Acquisition',
        confidence: 'high',
        verified: true,
        sourceUrl: null,
      },
      { email: 'careers@acme.dev', name: null, role: null, confidence: 'medium', verified: false, sourceUrl: null },
    ]);
  });

  it('tomba: key + secret headers', async () => {
    const { http, calls } = fake([
      [
        /api\.tomba\.io\/v1\/domain-search/,
        () => ({ data: { emails: [{ email: 'hr@acme.dev', department: 'hr', score: 70 }] } }),
      ],
    ]);
    const r = await tomba(ctx(http), { apiKey: 'ta_x', secret: 'ts_y' }, 'acme.dev');
    expect(calls[0]!.init!.headers).toMatchObject({ 'x-tomba-key': 'ta_x', 'x-tomba-secret': 'ts_y' });
    expect(r.emails[0]).toMatchObject({ email: 'hr@acme.dev', confidence: 'medium' });
  });

  it('snov: token, start, polls until done', async () => {
    let polls = 0;
    const { http, calls } = fake([
      [/oauth\/access_token/, () => ({ access_token: 'tok', expires_in: 3600 })],
      [/domain-emails\/start/, () => ({ meta: { task_hash: 'abc' } })],
      [
        /domain-emails\/result\/abc/,
        () => (++polls < 2 ? { status: 'in_progress' } : { status: 'completed', data: [{ email: 'jobs@acme.dev' }] }),
      ],
    ]);
    const r = await snov(ctx(http), { clientId: 'c', clientSecret: 's' }, 'acme.dev');
    expect(calls[0]!.init!.body as string).toContain('grant_type=client_credentials');
    expect((calls[1]!.init!.headers as Record<string, string>).authorization).toBe('Bearer tok');
    expect(r.emails.map(e => e.email)).toEqual(['jobs@acme.dev']);
  });

  it('apollo: free search, reveals at most two hiring people, skips locked emails', async () => {
    const { http, calls } = fake([
      [
        /mixed_people\/api_search/,
        () => ({
          people: [
            { id: 'p3', title: 'Account Executive', has_email: true },
            { id: 'p1', title: 'Technical Recruiter', has_email: true },
            { id: 'p2', title: 'CTO', has_email: true },
            { id: 'p4', title: 'Recruiter', has_email: false },
          ],
        }),
      ],
      [
        /people\/match/,
        (_u, init) => {
          const { id } = JSON.parse(init!.body as string) as { id: string };
          return id === 'p1'
            ? {
                person: {
                  email: 'nina@acme.dev',
                  first_name: 'Nina',
                  last_name: 'R',
                  title: 'Technical Recruiter',
                  email_status: 'verified',
                },
              }
            : { person: { email: 'email_not_unlocked@domain.com' } };
        },
      ],
    ]);
    const r = await apollo(ctx(http), { apiKey: 'k' }, 'acme.dev');
    expect(calls.filter(c => c.url.includes('people/match'))).toHaveLength(2);
    expect(calls[0]!.url).toContain('q_organization_domains_list%5B%5D=acme.dev');
    expect(r.emails).toEqual([
      {
        email: 'nina@acme.dev',
        name: 'Nina R',
        role: 'Technical Recruiter',
        confidence: 'high',
        verified: true,
        sourceUrl: null,
      },
    ]);
  });

  it('getprospect: free search, finds at most two hiring people, a miss only skips that person', async () => {
    const { http, calls } = fake([
      [
        /people\/search/,
        () => ({
          data: [
            {
              full_name: 'Sam Sales',
              primary_position: { job_title: 'Account Executive' },
              email: { status: 'valid' },
            },
            {
              first_name: 'Asha',
              last_name: 'Rao',
              full_name: 'Asha Rao',
              primary_position: { job_title: 'Senior Technical Recruiter' },
              email: { status: 'valid', revealed: false },
            },
            { full_name: 'Gone Person', primary_position: { job_title: 'Recruiter' }, email: { status: 'invalid' } },
            { full_name: 'Chris Lead', primary_position: { job_title: 'CTO' }, email: { status: 'valid' } },
          ],
        }),
      ],
      [
        /email\/find/,
        (_u, init) => {
          const { data } = JSON.parse(init!.body as string) as { data: Record<string, string> };
          return data.first_name === 'Asha'
            ? { success: true, data: { email: 'Asha@Acme.dev', status: 'valid' } }
            : new Response(JSON.stringify({ success: false, errors: [{ name: 'NOT_FOUND' }] }), { status: 404 });
        },
      ],
    ]);
    const r = await getprospect(ctx(http), { apiKey: 'k' }, 'acme.dev');
    const search = JSON.parse(calls[0]!.init!.body as string) as {
      filters: { company: { domain: { include: string[] } }; person_job_title: { include: string[] } };
    };
    expect(search.filters.company.domain.include).toEqual(['acme.dev']);
    expect(search.filters.person_job_title.include).not.toContain('hr');
    expect((calls[0]!.init!.headers as Record<string, string>)['x-api-key']).toBe('k');
    const finds = calls.filter(c => c.url.endsWith('/email/find'));
    expect(finds.map(c => (JSON.parse(c.init!.body as string) as { data: object }).data)).toEqual([
      { first_name: 'Asha', last_name: 'Rao', domain: 'acme.dev' },
      { full_name: 'Chris Lead', domain: 'acme.dev' },
    ]);
    expect(r.emails).toEqual([
      {
        email: 'asha@acme.dev',
        name: 'Asha Rao',
        role: 'Senior Technical Recruiter',
        confidence: 'high',
        verified: true,
        sourceUrl: null,
      },
    ]);
  });

  it('getprospect: uses an already revealed email and stops on a credits error', async () => {
    const revealed = fake([
      [
        /people\/search/,
        () => ({
          data: [
            {
              full_name: 'Mei Lin',
              primary_position: { job_title: 'HR Manager' },
              email: { status: 'accept_all', revealed: true, address: 'mei@acme.dev' },
            },
          ],
        }),
      ],
    ]);
    const r = await getprospect(ctx(revealed.http), { apiKey: 'k' }, 'acme.dev');
    expect(revealed.calls).toHaveLength(1);
    expect(r.emails.map(e => [e.email, e.verified])).toEqual([['mei@acme.dev', false]]);

    const broke = fake([
      [/people\/search/, () => ({ data: [{ full_name: 'Asha Rao', primary_position: { job_title: 'Recruiter' } }] })],
      [/email\/find/, () => new Response('{}', { status: 402 })],
    ]);
    await expect(getprospect(ctx(broke.http), { apiKey: 'k' }, 'acme.dev')).rejects.toThrow('HTTP 402');
  });
});

describe('csv', () => {
  it('parses quotes, commas and newlines inside fields', () => {
    expect(parseCsv('a,b\r\n"x, y","he said ""hi""\nthere"\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'he said "hi"\nthere'],
    ]);
  });

  it('maps flexible headers and reports bad rows by line', () => {
    const { rows, errors } = contactsFromCsv(
      'Email,Full Name,Job Title,Company Name,Website\nHR@Acme.dev,Riya,Recruiter,Acme,https://www.acme.dev/careers\nnot-an-email,,,Acme,\nx@beta.dev,,,,\n',
    );
    expect(rows).toEqual([
      {
        line: 2,
        contact: { email: 'hr@acme.dev', name: 'Riya', role: 'Recruiter', company: 'Acme', domain: 'acme.dev' },
      },
    ]);
    expect(errors.map(e => e.line)).toEqual([3, 4]);
    expect(contactsFromCsv('name\nx').errors[0]!.message).toMatch(/email/);
  });
});
