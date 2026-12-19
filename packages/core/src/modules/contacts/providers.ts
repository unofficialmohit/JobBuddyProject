import type { Confidence } from '@jobbuddy/shared';
import { HttpError, type Http } from '@core/modules/jobs/http';
import {
  HIRING_ROLE,
  LEADER_ROLE,
  inboxConfidence,
  personConfidence,
  type FoundEmail,
} from '@core/modules/contacts/emails';

/*
 * Email-finder services. Each takes the company's domain and returns emails; Hunter can also find the domain
 * from the company name. Calls cost credits on the user's plan, so each runs once per company (see contact_lookups).
 */

export type ProviderResult = { emails: FoundEmail[]; domain?: string | null };
type Keys = Record<string, string>;
type Ctx = { http: Http; sleep: (ms: number) => Promise<void> };

const fullName = (first?: string | null, last?: string | null) =>
  [first, last].filter(Boolean).join(' ').trim() || null;
const lower = (s: string | null | undefined) => (s ? s.trim().toLowerCase() : '');

/** A person from a finder, or a generic inbox when there is no name. */
function found(
  email: string,
  name: string | null,
  role: string | null,
  score: number | null,
  verified: boolean,
): FoundEmail | null {
  const e = lower(email);
  if (!e.includes('@')) return null;
  const confidence = name ? personConfidence(score, role, verified) : (inboxConfidence(e, false) ?? 'low');
  return { email: e, name, role, confidence, verified, sourceUrl: null };
}

/* ---------- Hunter: GET /v2/domain-search (header X-API-KEY) ---------- */

type HunterEmail = {
  value?: string;
  type?: string;
  confidence?: number;
  first_name?: string | null;
  last_name?: string | null;
  position?: string | null;
  department?: string | null;
  verification?: { status?: string | null } | null;
};

export async function hunter(
  { http }: Ctx,
  keys: Keys,
  domain: string | null,
  company: string,
): Promise<ProviderResult> {
  const params = new URLSearchParams(domain ? { domain } : { company });
  params.set('limit', '10'); // the free plan allows at most 10
  const res = await http.json<{ data?: { domain?: string | null; emails?: HunterEmail[] } }>(
    `https://api.hunter.io/v2/domain-search?${params.toString()}`,
    { headers: { 'x-api-key': keys.apiKey ?? '' } },
  );
  const emails = (res.data?.emails ?? []).map(e =>
    found(
      e.value ?? '',
      fullName(e.first_name, e.last_name),
      e.position ?? (e.department === 'hr' ? 'HR' : null),
      e.confidence ?? null,
      e.verification?.status === 'valid',
    ),
  );
  return { emails: emails.filter((e): e is FoundEmail => !!e), domain: res.data?.domain ?? domain };
}

/* ---------- Tomba: GET /v1/domain-search (headers X-Tomba-Key, X-Tomba-Secret) ---------- */

type TombaEmail = {
  email?: string;
  first_name?: string | null;
  last_name?: string | null;
  position?: string | null;
  department?: string | null;
  score?: number | null;
  verification?: { status?: string | null } | null;
};

export async function tomba({ http }: Ctx, keys: Keys, domain: string): Promise<ProviderResult> {
  const res = await http.json<{ data?: { emails?: TombaEmail[] } }>(
    `https://api.tomba.io/v1/domain-search?domain=${encodeURIComponent(domain)}&limit=10`,
    { headers: { 'x-tomba-key': keys.apiKey ?? '', 'x-tomba-secret': keys.secret ?? '' } },
  );
  const emails = (res.data?.emails ?? []).map(e =>
    found(
      e.email ?? '',
      fullName(e.first_name, e.last_name),
      e.position ?? (e.department === 'hr' ? 'HR' : null),
      e.score ?? null,
      e.verification?.status === 'valid',
    ),
  );
  return { emails: emails.filter((e): e is FoundEmail => !!e) };
}

/* ---------- Snov: OAuth token, then async domain search (start → poll result) ---------- */

const SNOV_POLLS = 5;
const SNOV_POLL_GAP_MS = 2000;

export async function snov({ http, sleep }: Ctx, keys: Keys, domain: string): Promise<ProviderResult> {
  const tokenBody = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: keys.clientId ?? '',
    client_secret: keys.clientSecret ?? '',
  });
  const token = JSON.parse(
    await http.text('https://api.snov.io/v1/oauth/access_token', {
      method: 'POST',
      body: tokenBody.toString(),
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
    }),
  ) as { access_token?: string };
  if (!token.access_token) throw new Error('Snov did not return an access token');
  const auth = { authorization: `Bearer ${token.access_token}` };

  const start = await http.postJson<{ meta?: { task_hash?: string } }>(
    'https://api.snov.io/v2/domain-search/domain-emails/start',
    { domain },
    { headers: auth },
  );
  const task = start.meta?.task_hash;
  if (!task) throw new Error('Snov did not start the search');
  for (let i = 0; i < SNOV_POLLS; i++) {
    await sleep(SNOV_POLL_GAP_MS);
    const r = await http.json<{ status?: string; data?: { email?: string }[] }>(
      `https://api.snov.io/v2/domain-search/domain-emails/result/${encodeURIComponent(task)}`,
      { headers: auth },
    );
    if (r.status === 'in_progress') continue;
    const emails = (r.data ?? []).map(d => found(d.email ?? '', null, null, null, false));
    return { emails: emails.filter((e): e is FoundEmail => !!e) };
  }
  throw new Error('Snov search did not finish in time');
}

/* ---------- Apollo: free people search by titles, then reveal at most two emails (costs credits) ---------- */

type ApolloPerson = { id?: string; first_name?: string; title?: string | null; has_email?: boolean };
type ApolloMatch = {
  person?: {
    email?: string | null;
    first_name?: string;
    last_name?: string;
    title?: string | null;
    email_status?: string | null;
  } | null;
};

const APOLLO_TITLES = ['recruiter', 'talent acquisition', 'hr', 'human resources', 'engineering manager', 'cto'];
const APOLLO_REVEALS = 2;

export async function apollo({ http }: Ctx, keys: Keys, domain: string): Promise<ProviderResult> {
  const headers = { 'x-api-key': keys.apiKey ?? '', 'cache-control': 'no-cache' };
  const params = new URLSearchParams({ per_page: '10', include_similar_titles: 'true' });
  params.append('q_organization_domains_list[]', domain);
  for (const t of APOLLO_TITLES) params.append('person_titles[]', t);
  const search = await http.postJson<{ people?: ApolloPerson[] }>(
    `https://api.apollo.io/api/v1/mixed_people/api_search?${params.toString()}`,
    {},
    { headers },
  );
  // hiring people first, then leaders; only reveal those that have an email on file
  const people = (search.people ?? [])
    .filter(p => p.id && p.has_email)
    .sort((a, b) => rolePriority(a.title) - rolePriority(b.title))
    .slice(0, APOLLO_REVEALS);
  const emails: FoundEmail[] = [];
  for (const p of people) {
    const m = await http.postJson<ApolloMatch>(
      'https://api.apollo.io/api/v1/people/match',
      { id: p.id, domain },
      { headers },
    );
    const person = m.person;
    const email = person?.email;
    if (!email || /email_not_unlocked|domain\.com$/.test(email)) continue;
    const f = found(
      email,
      fullName(person.first_name, person.last_name),
      person.title ?? p.title ?? null,
      null,
      person.email_status === 'verified',
    );
    if (f) emails.push(f);
  }
  return { emails };
}

/* ---------- GetProspect: free people search by titles, then find at most two emails (costs credits) ---------- */

type GetProspectPerson = {
  full_name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  email?: { status?: string | null; address?: string | null; revealed?: boolean | null } | null;
  primary_position?: { job_title?: string | null } | null;
};
type GetProspectFind = { success?: boolean; data?: { email?: string | null; status?: string | null } | null };

const GETPROSPECT_API = 'https://api.getprospect.com/v2';
/** titles are matched as substrings here, so no bare "hr" (it would match unrelated titles) */
const GETPROSPECT_TITLES = [
  'recruiter',
  'talent acquisition',
  'human resources',
  'hr manager',
  'hr business partner',
  'people operations',
  'engineering manager',
  'cto',
];
const GETPROSPECT_FINDS = 2;
/** the email finder checks the mailbox live and can take over a minute */
const GETPROSPECT_FIND_TIMEOUT_MS = 95_000;
/** misses (404), timeouts (408) and rejected names (422) only skip that person; credit or key errors stop the step */
const GETPROSPECT_SKIP = new Set([404, 408, 422]);

export async function getprospect({ http }: Ctx, keys: Keys, domain: string): Promise<ProviderResult> {
  const headers = { 'x-api-key': keys.apiKey ?? '' };
  // searching is free without the enrich flags; it already says whether an email is known
  const search = await http.postJson<{ data?: GetProspectPerson[] }>(
    `${GETPROSPECT_API}/people/search`,
    {
      filters: {
        company: { domain: { include: [domain] } },
        person_job_title: { include: GETPROSPECT_TITLES },
      },
      page: 1,
      per_page: 25,
    },
    { headers },
  );
  const people = (search.data ?? [])
    .filter(p => (p.full_name || p.first_name) && !['invalid', 'not_found'].includes(lower(p.email?.status)))
    .sort((a, b) => rolePriority(a.primary_position?.job_title) - rolePriority(b.primary_position?.job_title))
    .slice(0, GETPROSPECT_FINDS);

  const emails: FoundEmail[] = [];
  for (const p of people) {
    const name = p.full_name?.trim() || fullName(p.first_name, p.last_name);
    const role = p.primary_position?.job_title ?? null;
    let email = p.email?.revealed ? p.email.address : null;
    let status = lower(p.email?.status);
    if (!email) {
      const who =
        p.first_name && p.last_name ? { first_name: p.first_name, last_name: p.last_name } : { full_name: name ?? '' };
      try {
        const r = await http.postJson<GetProspectFind>(
          `${GETPROSPECT_API}/email/find`,
          { data: { ...who, domain } },
          { headers, timeoutMs: GETPROSPECT_FIND_TIMEOUT_MS },
        );
        if (r.success === false) continue;
        email = r.data?.email ?? null;
        status = lower(r.data?.status);
      } catch (err) {
        if (err instanceof HttpError && GETPROSPECT_SKIP.has(err.status)) continue;
        throw err;
      }
    }
    if (!email || status === 'not_found' || status === 'invalid') continue;
    const f = found(email, name, role, null, status === 'valid');
    if (f) emails.push(f);
  }
  return { emails };
}

/* ---------- Skrap: HR decision-makers with verified emails, then find-email for named people without one ---------- */

type SkrapPerson = {
  fullName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  title?: string | null;
  email?: { address?: string | null; status?: string | null } | null;
};
type SkrapFind = { email?: string | null; status?: string | null; score?: number | null; catchAll?: boolean | null };

const SKRAP_API = 'https://api.skrap.ai/api/v2';
const SKRAP_TITLES = ['recruiter', 'talent acquisition', 'HR manager', 'hiring manager', 'people partner'];
const SKRAP_LIMIT = 5;
/** named people without an email are looked up one by one (1 credit each, only when found) */
const SKRAP_FINDS = 3;

/** valid → high, risky or catch-all → medium, invalid/unknown → no contact */
function skrapConfidence(status: string, catchAll: boolean): Confidence | null {
  if (status === 'valid') return catchAll ? 'medium' : 'high';
  if (status === 'risky') return 'medium';
  return null;
}

export async function skrap({ http }: Ctx, keys: Keys, domain: string): Promise<ProviderResult> {
  const headers = { 'x-api-key': keys.apiKey ?? '' };
  const emails: FoundEmail[] = [];
  const add = (address: string | null | undefined, name: string | null, role: string | null, c: Confidence | null) => {
    const e = lower(address);
    if (!c || !e.includes('@')) return;
    emails.push({ email: e, name, role, confidence: c, verified: c === 'high', sourceUrl: null });
  };

  // 401 (bad or expired key) and 402 (no credits) throw out of the step: nothing more is called this run
  const search = await http.postJson<{ people?: SkrapPerson[] }>(
    `${SKRAP_API}/enrich/decision-makers`,
    { domain, role: 'hr', titles: SKRAP_TITLES, limit: SKRAP_LIMIT },
    { headers },
  );
  const missing: SkrapPerson[] = [];
  for (const p of search.people ?? []) {
    const name = p.fullName?.trim() || fullName(p.firstName, p.lastName);
    if (p.email?.address) add(p.email.address, name, p.title ?? null, skrapConfidence(lower(p.email.status), false));
    else if (name && (p.firstName || p.fullName)) missing.push(p);
  }

  for (const p of missing.slice(0, SKRAP_FINDS)) {
    const name = p.fullName?.trim() || fullName(p.firstName, p.lastName);
    const who = p.firstName && p.lastName ? { firstName: p.firstName, lastName: p.lastName } : { fullName: name ?? '' };
    try {
      const r = await http.postJson<SkrapFind>(`${SKRAP_API}/find-email`, { ...who, domain }, { headers });
      add(r.email, name, p.title ?? null, skrapConfidence(lower(r.status), !!r.catchAll));
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
      if (err.status === 401 || err.status === 402) throw err;
      if (err.status === 429) break; // rate limited: keep what was found
      // a miss or an unresolvable company only skips that person
    }
  }
  return { emails };
}

/* ---------- shared by the people-search finders below ---------- */

const PEOPLE_TITLES = ['recruiter', 'talent acquisition', 'HR manager', 'hiring manager', 'people partner'];
const PEOPLE_FINDS = 3;
const nameKey = (n: string | null | undefined) => lower(n).replace(/\s+/g, ' ');
/** one result per person, first name + last name, skipping people another step already has an email for */
const alreadyKnown = (known: ReadonlySet<string>, name: string | null) => !!name && known.has(nameKey(name));

/* ---------- LeadMagic: people search (no emails), then email finder for at most three (valid only) ---------- */

type LeadMagicPerson = {
  contact_full_name?: string | null;
  contact_first_name?: string | null;
  contact_last_name?: string | null;
  contact_job_title?: string | null;
};
type LeadMagicFind = { email?: string | null; status?: string | null };

const LEADMAGIC_API = 'https://api.leadmagic.io';

export async function leadmagic(
  { http }: Ctx,
  keys: Keys,
  domain: string,
  known: ReadonlySet<string> = new Set(),
): Promise<ProviderResult> {
  const headers = { 'x-api-key': keys.apiKey ?? '' };
  // 401/402 throw out of the step; a 429 keeps what was found
  const search = await http.postJson<{ people?: LeadMagicPerson[] }>(
    `${LEADMAGIC_API}/v3/people/search`,
    {
      company_domain: domain,
      titles: [...PEOPLE_TITLES, 'head of people'],
      people_filters: { contact_job_function: ['Human Resources'] },
      limit: 5,
    },
    { headers },
  );
  const people = (search.people ?? [])
    .filter(p => p.contact_first_name && p.contact_last_name)
    .filter(p => !alreadyKnown(known, p.contact_full_name ?? fullName(p.contact_first_name, p.contact_last_name)))
    .sort((a, b) => rolePriority(a.contact_job_title) - rolePriority(b.contact_job_title))
    .slice(0, PEOPLE_FINDS);

  const emails: FoundEmail[] = [];
  for (const p of people) {
    try {
      const r = await http.postJson<LeadMagicFind>(
        `${LEADMAGIC_API}/v1/people/email-finder`,
        { first_name: p.contact_first_name, last_name: p.contact_last_name, domain },
        { headers },
      );
      if (lower(r.status) !== 'valid') continue;
      const f = found(
        r.email ?? '',
        p.contact_full_name?.trim() || fullName(p.contact_first_name, p.contact_last_name),
        p.contact_job_title ?? null,
        null,
        true,
      );
      if (f) emails.push({ ...f, confidence: 'high' });
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
      if (err.status === 401 || err.status === 402) throw err;
      if (err.status === 429) break;
    }
  }
  return { emails };
}

/* ---------- Prospeo: person search, then enrich at most three (verified emails only) ---------- */

type ProspeoPerson = {
  person?: {
    person_id?: string | null;
    first_name?: string | null;
    last_name?: string | null;
    full_name?: string | null;
    current_job_title?: string | null;
  } | null;
};

const PROSPEO_API = 'https://api.prospeo.io';
const PROSPEO_STOP = new Set(['INVALID_API_KEY', 'INSUFFICIENT_CREDITS']);
const PROSPEO_TITLE = /recruit|talent|\bhr\b|human resources|hiring|people/i;

/** Prospeo reports most failures as HTTP 400 with an error_code in the body */
function prospeoCode(err: HttpError): string {
  try {
    return String((JSON.parse(err.detail ?? '') as { error_code?: string }).error_code ?? '');
  } catch {
    return '';
  }
}

export async function prospeo(
  { http }: Ctx,
  keys: Keys,
  domain: string,
  known: ReadonlySet<string> = new Set(),
): Promise<ProviderResult> {
  const headers = { 'x-key': keys.apiKey ?? '' };
  let search: { results?: ProspeoPerson[] };
  try {
    search = await http.postJson(
      `${PROSPEO_API}/search-person`,
      {
        page: 1,
        filters: {
          company: { websites: { include: [domain] } },
          person_job_title: { include: PEOPLE_TITLES },
        },
      },
      { headers },
    );
  } catch (err) {
    if (err instanceof HttpError && err.status === 400 && prospeoCode(err) === 'NO_RESULTS') return { emails: [] };
    throw err;
  }
  const people = (search.results ?? [])
    .map(r => r.person)
    .filter(p => !!p && (p.person_id || (p.first_name && p.last_name)))
    .filter(p => PROSPEO_TITLE.test(p!.current_job_title ?? ''))
    .filter(p => !alreadyKnown(known, p!.full_name ?? fullName(p!.first_name, p!.last_name)))
    .sort((a, b) => rolePriority(a!.current_job_title) - rolePriority(b!.current_job_title))
    .slice(0, PEOPLE_FINDS);

  const emails: FoundEmail[] = [];
  for (const p of people) {
    try {
      const r = await http.postJson<{
        person?: { email?: { status?: string | null; revealed?: boolean | null; email?: string | null } | null };
      }>(
        `${PROSPEO_API}/enrich-person`,
        {
          only_verified_email: true,
          data: p!.person_id
            ? { person_id: p!.person_id }
            : { first_name: p!.first_name, last_name: p!.last_name, company_website: domain },
        },
        { headers },
      );
      const e = r.person?.email;
      if (!e?.email || !e.revealed || e.email.includes('*') || e.status !== 'VERIFIED') continue;
      const f = found(
        e.email,
        p!.full_name?.trim() || fullName(p!.first_name, p!.last_name),
        p!.current_job_title ?? null,
        null,
        true,
      );
      if (f) emails.push({ ...f, confidence: 'high' });
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
      if (err.status === 401 || err.status === 402 || PROSPEO_STOP.has(prospeoCode(err))) throw err;
      if (err.status === 429) break;
      // NO_MATCH and other misses only skip that person
    }
  }
  return { emails };
}

const rolePriority = (title: string | null | undefined) =>
  HIRING_ROLE.test(title ?? '') ? 0 : LEADER_ROLE.test(title ?? '') ? 1 : 2;
