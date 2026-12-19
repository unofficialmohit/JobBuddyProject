import type { Http } from '@core/modules/jobs/http';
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

const rolePriority = (title: string | null | undefined) =>
  HIRING_ROLE.test(title ?? '') ? 0 : LEADER_ROLE.test(title ?? '') ? 1 : 2;
