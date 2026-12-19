import { describe, expect, it } from 'vitest';
import { COMPANY_INBOXES, type ContactSource, formatPostedAt, splitCompanyInboxes } from '@jobbuddy/shared';
import { contactsFromCsv, parseCsv } from '@core/modules/contacts/csv';
import { contactRank, extractEmails, inboxConfidence, personConfidence } from '@core/modules/contacts/emails';
import { apollo, getprospect, hunter, leadmagic, prospeo, skrap, snov, tomba } from '@core/modules/contacts/providers';
import { aiStep } from '@core/modules/contacts/service';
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

describe('skrap', () => {
  const person = (first: string, last: string, title: string, email: object | null) => ({
    fullName: `${first} ${last}`,
    firstName: first,
    lastName: last,
    title,
    email,
  });

  it('maps statuses to confidence and finds emails for named people without one', async () => {
    const { http, calls } = fake([
      [
        /enrich\/decision-makers/,
        () => ({
          people: [
            person('Asha', 'Rao', 'Senior Recruiter', { address: 'Asha@Acme.dev', status: 'valid' }),
            person('Bo', 'Li', 'HR Manager', { address: 'bo@acme.dev', status: 'invalid' }),
            person('Cy', 'Ng', 'Talent Acquisition Lead', null),
            person('Di', 'Op', 'Hiring Manager', null),
          ],
        }),
      ],
      [
        /find-email/,
        (_u, init) =>
          (JSON.parse(init!.body as string) as { firstName: string }).firstName === 'Cy'
            ? { email: 'cy@acme.dev', status: 'risky', score: 60, catchAll: false }
            : { email: null, status: 'unknown', score: null },
      ],
    ]);
    const r = await skrap(ctx(http), { apiKey: 'k' }, 'acme.dev');
    expect((calls[0]!.init!.headers as Record<string, string>)['x-api-key']).toBe('k');
    expect(JSON.parse(calls[0]!.init!.body as string)).toMatchObject({ domain: 'acme.dev', role: 'hr', limit: 5 });
    expect(r.emails.map(e => [e.email, e.confidence, e.verified])).toEqual([
      ['asha@acme.dev', 'high', true],
      ['cy@acme.dev', 'medium', false],
    ]);
  });

  it('stops on a credits error, and keeps results when rate limited', async () => {
    const broke = fake([[/decision-makers/, () => new Response('{}', { status: 402 })]]);
    await expect(skrap(ctx(broke.http), { apiKey: 'k' }, 'acme.dev')).rejects.toThrow('HTTP 402');

    const limited = fake([
      [
        /decision-makers/,
        () => ({
          people: [
            person('Asha', 'Rao', 'Recruiter', { address: 'asha@acme.dev', status: 'valid' }),
            person('Cy', 'Ng', 'Recruiter', null),
          ],
        }),
      ],
      [/find-email/, () => new Response('{}', { status: 429 })],
    ]);
    const r = await skrap(ctx(limited.http), { apiKey: 'k' }, 'acme.dev');
    expect(r.emails.map(e => e.email)).toEqual(['asha@acme.dev']);
  });
});

describe('leadmagic', () => {
  const people = [
    {
      contact_full_name: 'Asha Rao',
      contact_first_name: 'Asha',
      contact_last_name: 'Rao',
      contact_job_title: 'Recruiter',
    },
    { contact_full_name: 'Bo Li', contact_first_name: 'Bo', contact_last_name: 'Li', contact_job_title: 'HR Manager' },
    {
      contact_full_name: 'Cy Ng',
      contact_first_name: 'Cy',
      contact_last_name: 'Ng',
      contact_job_title: 'Head of People',
    },
  ];

  it('searches people, skips known names, keeps only valid emails', async () => {
    const { http, calls } = fake([
      [/people\/search/, () => ({ people })],
      [
        /email-finder/,
        (_u, init) =>
          (JSON.parse(init!.body as string) as { first_name: string }).first_name === 'Asha'
            ? { email: 'Asha@Acme.dev', status: 'valid' }
            : { email: null, status: 'unknown' },
      ],
    ]);
    const r = await leadmagic(ctx(http), { apiKey: 'k' }, 'acme.dev', new Set(['cy ng']));
    expect((calls[0]!.init!.headers as Record<string, string>)['x-api-key']).toBe('k');
    expect(JSON.parse(calls[0]!.init!.body as string)).toMatchObject({ company_domain: 'acme.dev', limit: 5 });
    expect(calls.filter(c => c.url.endsWith('/email-finder'))).toHaveLength(2);
    expect(r.emails.map(e => [e.email, e.confidence, e.verified])).toEqual([['asha@acme.dev', 'high', true]]);
  });

  it('stops on a credits error, keeps results when rate limited', async () => {
    const broke = fake([[/people\/search/, () => new Response('{}', { status: 402 })]]);
    await expect(leadmagic(ctx(broke.http), { apiKey: 'k' }, 'acme.dev')).rejects.toThrow('HTTP 402');
    const limited = fake([
      [/people\/search/, () => ({ people })],
      [/email-finder/, () => new Response('{}', { status: 429 })],
    ]);
    expect((await leadmagic(ctx(limited.http), { apiKey: 'k' }, 'acme.dev')).emails).toEqual([]);
  });
});

describe('prospeo', () => {
  const results = [
    { person: { person_id: 'p1', full_name: 'Asha Rao', current_job_title: 'Senior Recruiter' } },
    { person: { person_id: 'p2', full_name: 'Bo Li', current_job_title: 'HR Manager' } },
    { person: { person_id: 'p3', full_name: 'Sam Sales', current_job_title: 'Account Executive' } },
    { person: { person_id: 'p4', full_name: 'Cy Ng', current_job_title: 'Talent Partner' } },
  ];
  const err400 = (code: string) => new Response(JSON.stringify({ error: true, error_code: code }), { status: 400 });

  it('enriches hiring people, skips misses, masked and unverified emails', async () => {
    const { http, calls } = fake([
      [/search-person/, () => ({ error: false, results })],
      [
        /enrich-person/,
        (_u, init) => {
          const id = (JSON.parse(init!.body as string) as { data: { person_id: string } }).data.person_id;
          if (id === 'p1')
            return { error: false, person: { email: { status: 'VERIFIED', revealed: true, email: 'Asha@Acme.dev' } } };
          if (id === 'p2') return err400('NO_MATCH');
          return { error: false, person: { email: { status: 'VERIFIED', revealed: true, email: 'c*@acme.dev' } } };
        },
      ],
    ]);
    const r = await prospeo(ctx(http), { apiKey: 'k' }, 'acme.dev');
    expect((calls[0]!.init!.headers as Record<string, string>)['x-key']).toBe('k');
    expect(calls.filter(c => c.url.endsWith('/enrich-person'))).toHaveLength(3);
    expect(r.emails.map(e => [e.email, e.confidence])).toEqual([['asha@acme.dev', 'high']]);
  });

  it('stops on a key or credits error, keeps results when rate limited', async () => {
    const broke = fake([
      [/search-person/, () => ({ results })],
      [/enrich-person/, () => err400('INSUFFICIENT_CREDITS')],
    ]);
    await expect(prospeo(ctx(broke.http), { apiKey: 'k' }, 'acme.dev')).rejects.toThrow('HTTP 400');
    const limited = fake([
      [/search-person/, () => ({ results })],
      [/enrich-person/, () => new Response('{}', { status: 429 })],
    ]);
    expect((await prospeo(ctx(limited.http), { apiKey: 'k' }, 'acme.dev')).emails).toEqual([]);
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

describe('ai step', () => {
  const chat = (content: string) => ({ choices: [{ message: { content } }] });
  const base = {
    company: 'Acme',
    domain: 'acme.dev',
    jobText:
      'Contact our recruiter Priya Sharma (Talent Partner), priya.sharma@acme.dev. Also Ravi Rao, Head of People.',
    sitePages: [],
    known: [{ name: 'Sam Lee', role: 'CTO', email: 'sam.lee@acme.dev' }],
  };
  const openai = { provider: 'openai' as const, model: 'm', apiKey: 'k' };
  const worker = (emails: object[]) =>
    ({
      healthy: () => Promise.resolve(true),
      scrapeEmails: () => Promise.resolve({ emails, error: null, website: null, pattern: null }),
    }) as never;
  const wEmail = (email: string, verified: boolean) => ({
    email,
    name: null,
    role: null,
    confidence: 'low',
    foundOn: null,
    method: 'smtp-verified',
    verified,
    mx: 'ok',
    score: 60,
    flags: [],
  });

  it('keeps only emails written in the text and verified guesses; drops hallucinations and unverified guesses', async () => {
    let n = 0;
    const { http } = fake([
      [
        /chat\/completions/,
        () => {
          n++;
          if (n === 1)
            return chat(
              JSON.stringify({
                people: [
                  { name: 'Priya Sharma', title: 'Talent Partner', email: 'Priya.Sharma@acme.dev', evidence: 'x' },
                  { name: 'Made Up', title: 'Recruiter', email: 'made.up@acme.dev', evidence: 'y' },
                  { name: 'Outside Person', title: 'Recruiter', email: 'x@other.com', evidence: 'y' },
                  { name: 'Ravi Rao', title: 'Head of People', email: null, evidence: 'z' },
                ],
              }),
            );
          return chat('{"format":"first.last"}');
        },
      ],
    ]);
    const out = await aiStep({
      ...base,
      http,
      creds: openai,
      scraper: worker([wEmail('ravi.rao@acme.dev', true), wEmail('rrao@acme.dev', false)]),
    });
    expect(out.emails.map(e => e.email).sort()).toEqual(['priya.sharma@acme.dev', 'ravi.rao@acme.dev']);
    expect(out.emails.find(e => e.email === 'priya.sharma@acme.dev')?.verified).toBe(false);
    expect(out.emails.find(e => e.email === 'ravi.rao@acme.dev')).toMatchObject({ verified: true, name: 'Ravi Rao' });
  });

  it('drops guesses when no worker can verify them', async () => {
    const { http } = fake([
      [
        /chat\/completions/,
        () =>
          chat(
            '{"people":[{"name":"Ravi Rao","title":"Recruiter","email":null,"evidence":"z"}],"format":"first.last"}',
          ),
      ],
    ]);
    const out = await aiStep({ ...base, http, creds: openai, scraper: null });
    expect(out.emails).toEqual([]);
    expect(out.notes.join()).toMatch(/dropped/);
  });

  it('web search (Claude): own-domain emails found in the result text only, pause_turn resumed', async () => {
    let turn = 0;
    const { http, calls } = fake([
      [
        /anthropic\.com/,
        () => {
          turn++;
          if (turn === 1) return { stop_reason: 'pause_turn', content: [{ type: 'text', text: '' }] };
          return {
            stop_reason: 'end_turn',
            content: [
              {
                type: 'text',
                text: 'talent@acme.dev - HR - https://acme.dev/careers\nfake@acme.dev - HR - nowhere\nhr@other.com - x',
                citations: [
                  { url: 'https://acme.dev/careers', title: 'Careers', cited_text: 'Write to talent@acme.dev' },
                ],
              },
            ],
          };
        },
      ],
    ]);
    const out = await aiStep({
      ...base,
      jobText: 'nothing here',
      known: [],
      http,
      creds: { provider: 'claude', model: 'm', apiKey: 'k' },
      scraper: null,
    });
    expect(turn).toBe(2);
    expect(out.emails.map(e => e.email).sort()).toEqual(['talent@acme.dev']);
    expect(out.emails.every(e => e.confidence === 'medium' && !e.verified)).toBe(true);
    expect(calls.some(c => (c.init?.body as string).includes('web_search_20260318'))).toBe(true);
  });

  it('turns refusal and bad keys into notes without throwing', async () => {
    const refuse = fake([[/anthropic\.com/, () => ({ stop_reason: 'refusal', content: [] })]]);
    const a = await aiStep({
      ...base,
      http: refuse.http,
      creds: { provider: 'claude', model: 'm', apiKey: 'k' },
      scraper: null,
    });
    expect(a.emails).toEqual([]);
    expect(a.errors.length).toBeGreaterThan(0);
    const bad = fake([[/openai\.com/, () => new Response('no', { status: 401 })]]);
    const b = await aiStep({ ...base, http: bad.http, creds: openai, scraper: null });
    expect(b.errors.join()).toMatch(/rejected the API key/);
  });

  it('skips web search for providers without it', async () => {
    const { http, calls } = fake([[/groq\.com/, () => chat('{"people":[]}')]]);
    await aiStep({ ...base, http, creds: { provider: 'groq', model: 'm', apiKey: 'k' }, scraper: null });
    expect(calls.every(c => c.url.includes('chat/completions'))).toBe(true);
  });
});

describe('company inboxes', () => {
  const c = (email: string, source: ContactSource, verified: boolean) => ({ email, source, verified });

  it('keeps confirmed or seen shared mailboxes, hiring ones first, and never pure guesses', () => {
    const list = [
      c('sales@acme.dev', 'scraper', true),
      c('jane.doe@acme.dev', 'scraper', true),
      c('hr@acme.dev', 'scraper', true),
      c('info@acme.dev', 'website', false),
      c('careers@acme.dev', 'pattern', false),
      c('support@acme.dev', 'hunter', true),
      c('admin@acme.dev', 'csv', false),
    ];
    const { inboxes, others } = splitCompanyInboxes(list);
    expect(inboxes.map(i => i.email)).toEqual(['hr@acme.dev', 'info@acme.dev', 'sales@acme.dev', 'support@acme.dev']);
    expect(others.map(i => i.email)).toEqual(['jane.doe@acme.dev', 'careers@acme.dev', 'admin@acme.dev']);
  });

  it('lists the 16 mailboxes with hiring first', () => {
    expect(COMPANY_INBOXES).toHaveLength(16);
    expect(COMPANY_INBOXES.indexOf('hiring')).toBeLessThan(COMPANY_INBOXES.indexOf('hello'));
  });
});

describe('formatPostedAt', () => {
  it('shows date and time in the given zone and locale', () => {
    expect(formatPostedAt('2026-12-19T10:15:00Z', 'en-IN', 'Asia/Kolkata')).toBe('19 Dec 2026, 3:45 PM');
    expect(formatPostedAt('2026-12-19T10:15:00Z', 'en-US', 'America/New_York')).toBe('Dec 19, 2026, 5:15 AM');
    expect(formatPostedAt('2026-12-19T10:15:00Z', 'de', 'Europe/Berlin')).toBe('19. Dez. 2026, 11:15');
  });

  it('shows only the date at exactly midnight UTC, in any zone', () => {
    expect(formatPostedAt('2026-12-19T00:00:00Z', 'en-IN', 'America/Los_Angeles')).toBe('19 Dec 2026');
    expect(formatPostedAt('2026-12-19T00:00:00.000Z', 'en-IN', 'Pacific/Auckland')).toBe('19 Dec 2026');
  });

  it('is empty for nothing or junk and falls back for a bad locale', () => {
    expect(formatPostedAt(null, 'en')).toBe('');
    expect(formatPostedAt('not a date', 'en')).toBe('');
    expect(formatPostedAt('2026-12-19T00:00:00Z', 'xx-invalid-locale-!!')).toBe('Dec 19, 2026');
  });
});
