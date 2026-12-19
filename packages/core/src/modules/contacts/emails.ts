import type { Confidence } from '@jobbuddy/shared';
import { decodeEntities } from '@core/modules/jobs/text';

/** One email found somewhere, before it is stored. */
export type FoundEmail = {
  email: string;
  name: string | null;
  role: string | null;
  confidence: Confidence;
  verified: boolean;
  sourceUrl: string | null;
};

const EMAIL =
  /[a-z0-9][a-z0-9._%+-]{0,63}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,24}/gi;

/** Inboxes that never reach a person who hires. */
const USELESS =
  /^(no-?reply|do-?not-?reply|donotreply|mailer-daemon|postmaster|abuse|privacy|gdpr|dpo|legal|security|billing|invoices?|accounts?|sales|marketing|press|media|pr|support|help|helpdesk|webmaster|admin|root|unsubscribe|newsletter|feedback|example|test|user|name|email|your-?email|you|someone)$/;
const PLACEHOLDER_DOMAINS =
  /(^|\.)(example\.(com|org|net)|domain\.com|email\.com|yourcompany\.com|company\.com|sentry\.io|wixpress\.com|sentry-next\.wixpress\.com)$/;
const FILE_LIKE = /\.(png|jpe?g|gif|svg|webp|css|js)$/;

/** Hiring inboxes: careers@, jobs@, hr@, talent@, recruiting@, hiring@, people@… */
const HIRING_INBOX =
  /^(careers?|jobs?|hr|hrd|human-?resources|talent|talent-?acquisition|ta|recruit(ing|ment|er|ers)?|hiring|people|work|joinus|join|apply|resumes?|cv)([._-]?(team|india|in|desk))?$/;
/** Inboxes that might reach someone useful (small companies): hello@, contact@, info@, team@, founders@ */
const GENERAL_INBOX = /^(hello|hi|contact|info|team|founders?|office|enquir(y|ies)|inquir(y|ies))$/;

/** Roles worth emailing about a job, best first. */
export const HIRING_ROLE =
  /\b(recruit\w*|talent|hr\b|human resources|people (ops|operations|partner|team)|hiring|ta\b|staffing)/i;
export const LEADER_ROLE = /\b(founder|co-?founder|ceo|cto|vp|head of|director|engineering manager|tech lead|chief)/i;

/** Undo common obfuscation: "jobs [at] acme [dot] com", "jobs(at)acme.com". */
const deobfuscate = (text: string) =>
  text
    .replace(/\s*[[({<]\s*at\s*[\])}>]\s*/gi, '@')
    .replace(/\s*[[({<]\s*dot\s*[\])}>]\s*/gi, '.')
    .replace(/&#64;|&commat;/g, '@');

/** Every plausible email in a text or HTML page, lowercased and deduped (mailto: links included). */
export function extractEmails(text: string): string[] {
  const plain = deobfuscate(decodeEntities(text.replace(/%40/g, '@')));
  const out = new Set<string>();
  for (const [raw] of plain.matchAll(EMAIL)) {
    const email = raw.toLowerCase().replace(/\.+$/, '');
    const [local = '', host = ''] = email.split('@');
    if (
      USELESS.test(local) ||
      PLACEHOLDER_DOMAINS.test(host) ||
      FILE_LIKE.test(email) ||
      /^\d+x$/.test(host.split('.')[0] ?? '')
    )
      continue;
    out.add(email);
  }
  return [...out];
}

export const emailDomain = (email: string) => email.split('@')[1] ?? '';

/** Same site or a subdomain of it: jobs@in.acme.com belongs to acme.com. */
export const sameDomain = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/** How useful an inbox found on a page or in a post is, from its local part. */
export function inboxConfidence(email: string, fromJobPost: boolean): Confidence | null {
  const local = email.split('@')[0] ?? '';
  if (fromJobPost) return 'high'; // the company wrote it in the posting for applicants
  if (HIRING_INBOX.test(local)) return 'medium';
  if (GENERAL_INBOX.test(local)) return 'low';
  // a person's address on the company site (e.g. priya.sharma@): could be anyone, keep as low
  return /^[a-z]+([._-][a-z]+)?$/.test(local) ? 'low' : null;
}

/** Confidence for a person returned by a finder service, from its score and their role. */
export function personConfidence(score: number | null, role: string | null, verified: boolean): Confidence {
  const relevant = !!role && (HIRING_ROLE.test(role) || LEADER_ROLE.test(role));
  if (relevant && (verified || (score ?? 0) >= 90)) return 'high';
  if (relevant || (score ?? 0) >= 80) return 'medium';
  return 'low';
}

/** Order contacts for display and for picking whom to email: hiring people, then leaders, then inboxes. */
export function contactRank(c: Pick<FoundEmail, 'email' | 'role' | 'confidence'>): number {
  const conf = { high: 0, medium: 10, low: 20 }[c.confidence];
  const local = c.email.split('@')[0] ?? '';
  const role = c.role ?? '';
  const kind = HIRING_ROLE.test(role) ? 0 : HIRING_INBOX.test(local) ? 1 : LEADER_ROLE.test(role) ? 2 : 3;
  return conf + kind;
}

const CONFIDENCE_ORDER: Record<Confidence, number> = { high: 0, medium: 1, low: 2 };

/** Merges two lists of found emails: one entry per address, the higher confidence wins, gaps (name, role, source) are filled. */
export function mergeFoundEmails(...lists: FoundEmail[][]): FoundEmail[] {
  const out = new Map<string, FoundEmail>();
  for (const e of lists.flat()) {
    const seen = out.get(e.email);
    if (!seen) {
      out.set(e.email, e);
      continue;
    }
    const [best, other] = CONFIDENCE_ORDER[e.confidence] < CONFIDENCE_ORDER[seen.confidence] ? [e, seen] : [seen, e];
    out.set(e.email, {
      ...best,
      name: best.name ?? other.name,
      role: best.role ?? other.role,
      verified: best.verified || other.verified,
      sourceUrl: best.sourceUrl ?? other.sourceUrl,
    });
  }
  return [...out.values()];
}
