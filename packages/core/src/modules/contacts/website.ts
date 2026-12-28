import dns from 'node:dns';
import type { Http } from '@core/modules/jobs/http';
import { companyKey } from '@core/modules/jobs/text';
import {
  extractEmails,
  emailDomain,
  inboxConfidence,
  sameDomain,
  type FoundEmail,
} from '@core/modules/contacts/emails';

/* ---------- the company's own domain ---------- */

/** Hosts that are never the company's own site: job boards, ATSs, social networks, link shorteners, free mail. */
const NOT_COMPANY =
  /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|myworkdaysite\.com|workday\.com|smartrecruiters\.com|bamboohr\.com|workable\.com|recruitee\.com|breezy\.hr|jobvite\.com|icims\.com|linkedin\.com|twitter\.com|x\.com|facebook\.com|instagram\.com|youtube\.com|youtu\.be|github\.com|gitlab\.com|medium\.com|glassdoor\.[a-z.]+|indeed\.[a-z.]+|naukri\.com|wellfound\.com|angel\.co|ycombinator\.com|google\.com|goo\.gl|bit\.ly|t\.co|lnkd\.in|notion\.site|notion\.so|calendly\.com|typeform\.com|forms\.gle|remotive\.com|remoteok\.com|weworkremotely\.com|himalayas\.app|jobicy\.com|arbeitnow\.com|adzuna\.[a-z.]+|careerjet\.[a-z.]+|themuse\.com|jooble\.org|devitjobs\.uk|findwork\.dev|jobviewtrack\.com|gmail\.com|googlemail\.com|yahoo\.[a-z.]+|outlook\.com|hotmail\.com|live\.com|icloud\.com|proton\.me|protonmail\.com|zoho\.com|rediffmail\.com)$/;

/** Second-level suffixes where the registrable domain has three labels: acme.co.in, acme.com.au. */
const TWO_PART_SUFFIX = /\.(co|com|net|org|ac|gov|edu)\.[a-z]{2}$/;

/** "careers.in.acme.co.in" → "acme.co.in" (good enough without a public-suffix list). */
export function registrableDomain(host: string): string {
  const h = host
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/\.$/, '');
  const labels = h.split('.');
  return labels.slice(TWO_PART_SUFFIX.test(h) ? -3 : -2).join('.');
}

/**
 * Best guess at the company's domain from its job posting: links and emails in the description, then the
 * posting URL. A host containing the company's name wins; job boards, social sites and free mail never count.
 */
export function guessDomain(company: string, description: string, jobUrl: string): string | null {
  const key = companyKey(company).replace(/\s+/g, '');
  const hosts: string[] = [];
  for (const [, host] of description.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) if (host) hosts.push(host);
  for (const email of extractEmails(description)) hosts.push(emailDomain(email));
  try {
    hosts.push(new URL(jobUrl).hostname);
  } catch {
    /* no usable posting URL */
  }
  const candidates = [...new Set(hosts.map(registrableDomain))].filter(d => d.includes('.') && !NOT_COMPANY.test(d));
  return candidates.find(d => key.length >= 3 && d.replace(/[^a-z0-9]/g, '').includes(key)) ?? null;
}

/* ---------- robots.txt ---------- */

type Rule = { allow: boolean; path: string };

/** Rules that apply to us: the "JobBuddy" group if present, otherwise "*". */
export function parseRobots(text: string): Rule[] {
  const groups = new Map<string, Rule[]>();
  let agents: string[] = [];
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const field = m[1]!.toLowerCase();
    const value = m[2]!.trim();
    if (field === 'user-agent') {
      agents = lastWasAgent ? [...agents, value.toLowerCase()] : [value.toLowerCase()];
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if ((field === 'allow' || field === 'disallow') && agents.length) {
      for (const a of agents) {
        const list = groups.get(a) ?? [];
        if (value) list.push({ allow: field === 'allow', path: value });
        groups.set(a, list);
      }
    }
  }
  return groups.get('jobbuddy') ?? groups.get('*') ?? [];
}

/** Longest matching rule wins; no matching rule means allowed. */
export function robotsAllows(rules: Rule[], path: string): boolean {
  let best: Rule | null = null;
  for (const r of rules) {
    const prefix = r.path.replace(/\*.*$/, '').replace(/\$$/, '');
    if (path.startsWith(prefix) && (!best || r.path.length > best.path.length)) best = r;
  }
  return best ? best.allow : true;
}

/* ---------- crawl ---------- */

const PAGES = ['/careers', '/jobs', '/contact', '/contact-us', '/about', '/'];
const PAGE_GAP_MS = 1000;

/**
 * Reads a few pages of the company site for emails on its own domain. One request per second, robots.txt respected,
 * at most one robots.txt + six pages. Missing pages are fine.
 */
export async function crawlSite(
  http: Http,
  domain: string,
  sleep: (ms: number) => Promise<void>,
  /** receives each page's raw text, for steps that read the site more closely */
  onPage?: (url: string, html: string) => void,
): Promise<FoundEmail[]> {
  const base = `https://${domain}`;
  const rules = parseRobots(await http.text(`${base}/robots.txt`).catch(() => ''));
  const found = new Map<string, FoundEmail>();
  for (const path of PAGES) {
    if (!robotsAllows(rules, path)) continue;
    await sleep(PAGE_GAP_MS);
    const html = await http.text(`${base}${path}`).catch(() => '');
    if (html) onPage?.(`${base}${path}`, html);
    for (const email of extractEmails(html)) {
      if (!sameDomain(emailDomain(email), domain) || found.has(email)) continue;
      const confidence = inboxConfidence(email, false);
      if (confidence)
        found.set(email, { email, name: null, role: null, confidence, verified: false, sourceUrl: `${base}${path}` });
    }
  }
  return [...found.values()];
}

/* ---------- mail server check ---------- */

export type MxCheck = (domain: string) => Promise<boolean>;

/**
 * Does the domain accept email? DNS first, then DNS-over-HTTPS when no DNS server answers: some networks block the
 * public ones the phone uses, and Node's own timeouts would wait over 30 s for them. No SMTP probing (that gets
 * senders blocked).
 */
export function createMxCheck(http: Http): MxCheck {
  const cache = new Map<string, boolean>();
  const resolver = new dns.promises.Resolver({ timeout: 2000, tries: 1 });
  // through `dns`: a named import of getServers would miss servers set later with dns.setServers
  resolver.setServers(dns.getServers());
  return async domain => {
    const known = cache.get(domain);
    if (known !== undefined) return known;
    let ok: boolean;
    try {
      ok = (await resolver.resolveMx(domain)).length > 0;
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === 'ENOTFOUND' || code === 'ENODATA') ok = false;
      else {
        const res = await http
          .json<{ Answer?: { type: number }[] }>(
            `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=MX`,
            {
              headers: { accept: 'application/dns-json' },
            },
          )
          .catch(() => null);
        ok = !!res?.Answer?.some(a => a.type === 15);
      }
    }
    cache.set(domain, ok);
    return ok;
  };
}

/** Guessed hiring inboxes for a domain that has a mail server. Always low confidence and unverified. */
export const PATTERN_INBOXES = ['careers', 'hr', 'jobs'] as const;
