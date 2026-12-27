import type { Db } from '@jobbuddy/db';
import {
  DISCOVERY_STEPS,
  PASTED_JOB_URL,
  type Confidence,
  type ContactImportResult,
  type ContactInput,
  type ContactListQuery,
  type ContactListResponse,
  type ContactSource,
  type ContactView,
  type DiscoveryResult,
  type DiscoveryStep,
  type DiscoveryStepName,
  EMAIL_FINDERS,
  type EmailFinder,
  type EmailFinderStatus,
  type EmailFindersInput,
  type ProviderName,
} from '@jobbuddy/shared';
import { AppError } from '@core/errors';
import {
  buildCandidates,
  buildCorpus,
  extractPeople,
  htmlToText,
  pickEmailFormat,
  searchEmails,
  type AiPerson,
} from '@core/modules/contacts/ai';
import { contactsFromCsv } from '@core/modules/contacts/csv';
import {
  contactRank,
  emailDomain,
  extractEmails,
  mergeFoundEmails,
  sameDomain,
  type FoundEmail,
} from '@core/modules/contacts/emails';
import {
  apollo,
  getprospect,
  hunter,
  leadmagic,
  prospeo,
  skrap,
  snov,
  tomba,
  type ProviderResult,
} from '@core/modules/contacts/providers';
import { createContactsRepository } from '@core/modules/contacts/repository';
import { crawlSite, guessDomain, PATTERN_INBOXES, type MxCheck } from '@core/modules/contacts/website';
import type { AiCredentials } from '@core/modules/ai/client';
import { supportsWebSearch } from '@core/modules/ai/search';
import type { Http } from '@core/modules/jobs/http';
import { createJobsRepository } from '@core/modules/jobs/repository';
import { companyKey } from '@core/modules/jobs/text';
import type { ScraperClient } from '@core/modules/scraper/client';
import type { createSettingsService } from '@core/modules/settings/service';

/** Paid or slow steps are not repeated for the same company within this window (unless forced). */
const LOOKUP_TTL_MS = 30 * 86_400_000;

type Deps = {
  http: Http;
  scraper?: ScraperClient | null;
  settings: Pick<
    ReturnType<typeof createSettingsService>,
    'resolveProviderKeys' | 'getAiCredentials' | 'disabledFinders' | 'saveDisabledFinders'
  >;
  hasMx: MxCheck;
  sleep: (ms: number) => Promise<void>;
};

/** The AI step stops starting new calls after this long (each call also has its own timeout). */
const AI_STEP_BUDGET_MS = 150_000;

const PROVIDER_STEPS: Partial<Record<DiscoveryStepName, ProviderName>> = {
  hunter: 'hunter',
  tomba: 'tomba',
  snov: 'snov',
  apollo: 'apollo',
  getprospect: 'getprospect',
  skrap: 'skrap',
  leadmagic: 'leadmagic',
  prospeo: 'prospeo',
};

/** 'https://www.acme.dev/x' → 'acme.dev' (null when it is not a URL) */
const domainOfUrl = (url: string): string | null => {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase() || null;
  } catch {
    return null;
  }
};

/** Worker score (0-100) to contact confidence; same bands as the worker. Without a score (older worker) the
 * worker's own confidence is used, and a confirmed mail server lifts low to medium. */
const workerConfidence = (e: { score: number | null; confidence: Confidence; mx: string }): Confidence => {
  if (e.score !== null) return e.score >= 50 ? 'high' : e.score >= 35 ? 'medium' : 'low';
  return e.mx === 'ok' && e.confidence === 'low' ? 'medium' : e.confidence;
};

type AiStepInput = {
  http: Http;
  scraper: ScraperClient | null;
  creds: AiCredentials;
  company: string;
  domain: string;
  jobText: string;
  sitePages: { url: string; text: string }[];
  known: { name: string | null; role: string | null; email: string }[];
};

/**
 * The AI step: (1) HR people from the text we already have, with emails kept only when written there, (2) the
 * domain's address format to build guesses for named people, kept only when the worker verified them, (3) web
 * search for providers that can. Failures become notes; nothing here throws.
 */
export async function aiStep(i: AiStepInput): Promise<{ emails: FoundEmail[]; errors: string[]; notes: string[] }> {
  const started = Date.now();
  const inTime = () => Date.now() - started < AI_STEP_BUDGET_MS;
  const errors: string[] = [];
  const notes: string[] = [];
  const found: FoundEmail[] = [];
  const msg = (err: unknown) => (err instanceof Error ? err.message : String(err));

  let people: AiPerson[] = [];
  try {
    const corpus = buildCorpus(i);
    people = await extractPeople(i.http, i.creds, corpus, i.domain);
    for (const p of people) {
      if (!p.email) continue;
      found.push({
        email: p.email,
        name: p.name,
        role: p.title || null,
        confidence: 'medium',
        verified: false,
        sourceUrl: null,
      });
    }
  } catch (err) {
    errors.push(msg(err));
  }

  const unnamed = people.filter(p => !p.email);
  if (unnamed.length && inTime()) {
    try {
      const observed = [...i.known.filter(k => sameDomain(emailDomain(k.email), i.domain)), ...found].map(o => ({
        name: o.name,
        email: o.email,
      }));
      const format = await pickEmailFormat(i.http, i.creds, i.domain, observed);
      const candidates = format ? buildCandidates(format, unnamed, i.domain) : new Map<string, AiPerson>();
      if (!i.scraper || !(await i.scraper.healthy())) {
        if (unnamed.length) notes.push('guessed addresses dropped: no worker to verify them');
      } else if (inTime()) {
        const names = unnamed.map(p => p.name).slice(0, 10);
        const scraped = await i.scraper.scrapeEmails({ company: i.company, domain: i.domain, names });
        for (const e of scraped.emails) {
          const email = e.email.trim().toLowerCase();
          if (!e.verified || !sameDomain(emailDomain(email), i.domain)) continue;
          const person = candidates.get(email);
          found.push({
            email,
            name: e.name ?? person?.name ?? null,
            role: e.role ?? person?.title ?? null,
            confidence: workerConfidence(e),
            verified: true,
            sourceUrl: e.foundOn,
          });
        }
      }
    } catch (err) {
      errors.push(msg(err));
    }
  }

  if (supportsWebSearch(i.creds.provider) && inTime()) {
    try {
      found.push(...(await searchEmails(i.http, i.creds, i.company, i.domain)));
    } catch (err) {
      errors.push(msg(err));
    }
  }
  return { emails: mergeFoundEmails(found), errors, notes };
}

const sortContacts = (list: ContactView[]) =>
  [...list].sort((a, b) => contactRank(a) - contactRank(b) || a.email.localeCompare(b.email));

/**
 * Lookup order: the API-based finders first (Hunter leads, as it can find the domain from the company name),
 * then the free methods. The waterfall stops at the first confident contact.
 */
const LOOKUP_ORDER: readonly DiscoveryStepName[] = [
  ...DISCOVERY_STEPS.filter(s => s in PROVIDER_STEPS),
  ...DISCOVERY_STEPS.filter(s => !(s in PROVIDER_STEPS)),
];

export function createContactsService(db: Db, deps: Deps) {
  /** The step each running lookup is on, so the app can show it live (key: user + job). */
  const running = new Map<string, DiscoveryStepName>();
  /** Listeners per running lookup, told on every step change (null: the lookup ended). Feeds the live stream. */
  const listeners = new Map<string, Set<(step: DiscoveryStepName | null) => void>>();
  const setRunning = (key: string, step: DiscoveryStepName | null) => {
    if (step) running.set(key, step);
    else running.delete(key);
    for (const fn of listeners.get(key) ?? []) fn(step);
  };

  const repo = createContactsRepository(db);
  const jobsRepo = createJobsRepository(db);
  const ctx = { http: deps.http, sleep: deps.sleep };

  async function companyIdFor(name: string, domain: string | null): Promise<string> {
    const ids = await jobsRepo.upsertCompanies([{ name, domain }]);
    const id = ids.get(companyKey(name));
    if (!id) throw new AppError('VALIDATION', 'Company name is not usable');
    return id;
  }

  return {
    /**
     * HR contact waterfall for a job's company. Free steps first, then finder services the user has keys for.
     * Stops as soon as a high-confidence contact exists. Steps that ran for this company in the last 30 days are not
     * repeated (their earlier results are already saved) unless `force` is set.
     */
    async discover(userId: string, jobId: string, force = false): Promise<DiscoveryResult> {
      const job = await repo.jobForUser(userId, jobId);
      if (!job) throw new AppError('NOT_FOUND', 'Job not found');
      let domain = job.domain ?? guessDomain(job.company, job.description, job.url);
      if (domain && !job.domain) await repo.setCompanyDomain(job.companyId, domain);

      const recent = force
        ? new Map<DiscoveryStepName, number>()
        : await repo.recentLookups(userId, job.companyId, new Date(Date.now() - LOOKUP_TTL_MS));
      const steps: DiscoveryStep[] = [];
      let websiteEmails: FoundEmail[] = [];
      const sitePages: { url: string; text: string }[] = [];
      let confident = (await repo.forCompany(userId, job.companyId)).some(c => c.confidence === 'high');

      const save = async (step: DiscoveryStepName, emails: FoundEmail[]) => {
        const source: ContactSource = step;
        const added = await repo.save(userId, job.companyId, source, emails);
        await repo.recordLookup(userId, job.companyId, step, emails.length);
        if (emails.some(e => e.confidence === 'high')) confident = true;
        steps.push({
          step,
          status: emails.length ? 'found' : 'none',
          found: emails.length,
          ...(added < emails.length ? { note: `${emails.length - added} already saved` } : {}),
        });
      };

      const disabled = new Set<string>(await deps.settings.disabledFinders(userId));
      const key = `${userId}:${jobId}`;
      try {
        for (const step of LOOKUP_ORDER) {
          if (disabled.has(step)) {
            steps.push({ step, status: 'skipped', found: 0, note: 'turned off' });
            continue;
          }
          if (confident) {
            steps.push({ step, status: 'skipped', found: 0, note: 'a confident contact was already found' });
            continue;
          }
          // finders that cannot run here are skipped first: never named live, nor shown as cached from another device
          const provider = PROVIDER_STEPS[step];
          if (provider && !(await deps.settings.resolveProviderKeys(userId, provider))) {
            steps.push({ step, status: 'skipped', found: 0, note: 'no API key' });
            continue;
          }
          if (step === 'scraper' && !deps.scraper) {
            steps.push({ step, status: 'skipped', found: 0, note: 'scraper worker not configured' });
            continue;
          }
          if (step === 'ai' && !(await deps.settings.getAiCredentials(userId))) {
            steps.push({ step, status: 'skipped', found: 0, note: 'no AI provider set up' });
            continue;
          }
          if (step !== 'job_post' && recent.has(step)) {
            steps.push({ step, status: 'cached', found: recent.get(step) ?? 0, note: 'ran in the last 30 days' });
            continue;
          }
          setRunning(key, step);
          try {
            if (step === 'job_post') {
              const emails = extractEmails(job.description).map((email): FoundEmail => ({
                email,
                name: null,
                role: null,
                confidence: 'high',
                verified: false,
                sourceUrl: job.url === PASTED_JOB_URL ? null : job.url,
              }));
              await save(step, emails);
            } else if (step === 'website') {
              if (!domain) steps.push({ step, status: 'skipped', found: 0, note: 'company website not known' });
              else {
                websiteEmails = await crawlSite(deps.http, domain, deps.sleep, (url, html) =>
                  sitePages.push({ url, text: htmlToText(html) }),
                );
                await save(step, websiteEmails);
              }
            } else if (step === 'scraper') {
              if (!deps.scraper)
                steps.push({ step, status: 'skipped', found: 0, note: 'scraper worker not configured' });
              else if (!(await deps.scraper.healthy()))
                steps.push({ step, status: 'error', found: 0, note: 'scraper worker is not reachable' });
              else {
                const known = await repo.forCompany(userId, job.companyId);
                const names = [...new Set(known.flatMap(c => (c.name ? [c.name] : [])))].slice(0, 10);
                const scraped = await deps.scraper.scrapeEmails({
                  company: job.company,
                  domain,
                  ...(names.length ? { names } : {}),
                });
                // no website known: the worker looks it up, and later steps can use it
                if (!domain && scraped.website) {
                  const site = domainOfUrl(scraped.website);
                  if (site) {
                    domain = site;
                    await repo.setCompanyDomain(job.companyId, site);
                  }
                }
                const found = scraped.emails.map((e): FoundEmail => ({
                  email: e.email.trim().toLowerCase(),
                  name: e.name,
                  role: e.role,
                  confidence: workerConfidence(e),
                  verified: e.verified,
                  sourceUrl: e.foundOn,
                }));
                // merged with the website step's result: one entry per address, best confidence, name/role kept
                await save(step, mergeFoundEmails(websiteEmails, found));
                const last = steps.at(-1)!;
                last.found = found.length;
                last.status = found.length ? 'found' : 'none';
                if (scraped.error) last.note = scraped.error;
              }
            } else if (step === 'ai') {
              const creds = await deps.settings.getAiCredentials(userId);
              if (!creds) steps.push({ step, status: 'skipped', found: 0, note: 'no AI provider set up' });
              else if (!domain) steps.push({ step, status: 'skipped', found: 0, note: 'company website not known' });
              else {
                const known = await repo.forCompany(userId, job.companyId);
                const outcome = await aiStep({
                  http: deps.http,
                  scraper: deps.scraper ?? null,
                  creds,
                  company: job.company,
                  domain,
                  jobText: job.description,
                  sitePages,
                  known: known.map(c => ({ name: c.name, role: c.role, email: c.email })),
                });
                if (outcome.emails.length || !outcome.errors.length) {
                  await save(step, outcome.emails);
                  const last = steps.at(-1)!;
                  const notes = [...outcome.errors, ...outcome.notes];
                  if (notes.length) last.note = [last.note, ...notes].filter(Boolean).join('; ');
                } else steps.push({ step, status: 'error', found: 0, note: outcome.errors.join('; ') });
              }
            } else if (step === 'pattern') {
              const have = await repo.forCompany(userId, job.companyId);
              if (!domain) steps.push({ step, status: 'skipped', found: 0, note: 'company website not known' });
              else if (have.length) steps.push({ step, status: 'skipped', found: 0, note: 'real contacts were found' });
              else if (!(await deps.hasMx(domain))) await save(step, []);
              else
                await save(
                  step,
                  PATTERN_INBOXES.map(local => ({
                    email: `${local}@${domain}`,
                    name: null,
                    role: null,
                    confidence: 'low' as const,
                    verified: false,
                    sourceUrl: null,
                  })),
                );
            } else {
              const provider = PROVIDER_STEPS[step]!;
              const keys = await deps.settings.resolveProviderKeys(userId, provider);
              if (!keys) {
                steps.push({ step, status: 'skipped', found: 0, note: 'no API key' });
                continue;
              }
              // Hunter can find the domain from the company name; the others need it
              if (!domain && step !== 'hunter') {
                steps.push({ step, status: 'skipped', found: 0, note: 'company website not known' });
                continue;
              }
              let result: ProviderResult;
              if (step === 'hunter') result = await hunter(ctx, keys, domain, job.company);
              else if (step === 'tomba') result = await tomba(ctx, keys, domain!);
              else if (step === 'snov') result = await snov(ctx, keys, domain!);
              else if (step === 'apollo') result = await apollo(ctx, keys, domain!);
              else if (step === 'skrap') result = await skrap(ctx, keys, domain!);
              else if (step === 'leadmagic' || step === 'prospeo') {
                // these two search people first and spend credits per email: skip people already found by name
                const known = new Set(
                  (await repo.forCompany(userId, job.companyId)).flatMap(c =>
                    c.name ? [c.name.trim().toLowerCase().replace(/\s+/g, ' ')] : [],
                  ),
                );
                result = await (step === 'leadmagic' ? leadmagic : prospeo)(ctx, keys, domain!, known);
              } else result = await getprospect(ctx, keys, domain!);
              if (!domain && result.domain) {
                domain = result.domain;
                await repo.setCompanyDomain(job.companyId, domain);
              }
              await save(step, result.emails);
            }
          } catch (err) {
            steps.push({ step, status: 'error', found: 0, note: err instanceof Error ? err.message : String(err) });
          }
        }
      } finally {
        setRunning(key, null);
      }

      return {
        companyId: job.companyId,
        company: job.company,
        domain,
        contacts: sortContacts(await repo.forCompany(userId, job.companyId)),
        steps,
      };
    },

    /** The source a running lookup for this job is checking right now, or null when none is running. */
    lookupProgress(userId: string, jobId: string): { step: DiscoveryStepName | null } {
      return { step: running.get(`${userId}:${jobId}`) ?? null };
    },

    /** Calls `fn` on every step change of this job's running lookup (null when it ends). Returns the unsubscribe. */
    onLookupProgress(userId: string, jobId: string, fn: (step: DiscoveryStepName | null) => void): () => void {
      const key = `${userId}:${jobId}`;
      const set = listeners.get(key) ?? new Set();
      set.add(fn);
      listeners.set(key, set);
      return () => {
        set.delete(fn);
        if (!set.size) listeners.delete(key);
      };
    },

    /** Every email finder with its on/off state and whether it can run now. */
    async finders(userId: string): Promise<EmailFinderStatus[]> {
      const disabled = new Set<string>(await deps.settings.disabledFinders(userId));
      const readyOf = async (finder: EmailFinder): Promise<EmailFinderStatus['needs'] | 'ready'> => {
        if (finder === 'ai') return (await deps.settings.getAiCredentials(userId)) ? 'ready' : 'ai';
        if (finder === 'scraper') {
          if (!deps.scraper) return 'scraper';
          return (await deps.scraper.healthy().catch(() => false)) ? 'ready' : 'scraper';
        }
        const provider = PROVIDER_STEPS[finder];
        if (provider) return (await deps.settings.resolveProviderKeys(userId, provider)) ? 'ready' : 'key';
        return 'ready';
      };
      return Promise.all(
        EMAIL_FINDERS.map(async (finder): Promise<EmailFinderStatus> => {
          const need = await readyOf(finder);
          return {
            finder,
            enabled: !disabled.has(finder),
            ready: need === 'ready',
            needs: need === 'ready' ? null : need,
            scrapy: finder === 'scraper' && need === 'ready' && !!(await deps.scraper?.usesScrapy()),
          };
        }),
      );
    },

    async setDisabledFinders(userId: string, input: EmailFindersInput): Promise<EmailFinderStatus[]> {
      await deps.settings.saveDisabledFinders(userId, input);
      return this.finders(userId);
    },

    async forJob(userId: string, jobId: string): Promise<ContactView[]> {
      const job = await repo.jobForUser(userId, jobId);
      if (!job) throw new AppError('NOT_FOUND', 'Job not found');
      return sortContacts(await repo.forCompany(userId, job.companyId));
    },

    async list(userId: string, query: ContactListQuery): Promise<ContactListResponse> {
      return repo.list(userId, query);
    },

    async add(userId: string, input: ContactInput): Promise<ContactView> {
      const companyId = await companyIdFor(input.company, input.domain ?? null);
      await repo.save(userId, companyId, 'manual', [
        {
          email: input.email,
          name: input.name ?? null,
          role: input.role ?? null,
          confidence: 'high',
          verified: false,
          sourceUrl: null,
        },
      ]);
      const saved = (await repo.forCompany(userId, companyId)).find(c => c.email === input.email);
      if (!saved) throw new AppError('INTERNAL', 'Could not save the contact');
      return saved;
    },

    /** CSV import: valid rows are saved, bad rows are reported by line; one bad row never blocks the rest. */
    async importCsv(userId: string, csv: string): Promise<ContactImportResult> {
      const { rows, errors } = contactsFromCsv(csv);
      let added = 0;
      const companyIds = new Map<string, string>();
      for (const { contact } of rows) {
        const key = companyKey(contact.company);
        let companyId = companyIds.get(key);
        if (!companyId) {
          companyId = await companyIdFor(contact.company, contact.domain ?? null);
          companyIds.set(key, companyId);
        }
        added += await repo.save(userId, companyId, 'csv', [
          {
            email: contact.email,
            name: contact.name ?? null,
            role: contact.role ?? null,
            confidence: 'high',
            verified: false,
            sourceUrl: null,
          },
        ]);
      }
      return { added, skipped: rows.length - added, errors };
    },

    async remove(userId: string, id: string): Promise<void> {
      if (!(await repo.remove(userId, id))) throw new AppError('NOT_FOUND', 'Contact not found');
    },
  };
}
