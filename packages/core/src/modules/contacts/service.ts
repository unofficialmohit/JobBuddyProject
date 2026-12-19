import type { Db } from '@jobbuddy/db';
import {
  DISCOVERY_STEPS,
  PASTED_JOB_URL,
  type ContactImportResult,
  type ContactInput,
  type ContactListQuery,
  type ContactListResponse,
  type ContactSource,
  type ContactView,
  type DiscoveryResult,
  type DiscoveryStep,
  type DiscoveryStepName,
  type ProviderName,
} from '@jobbuddy/shared';
import { AppError } from '@core/errors';
import { contactsFromCsv } from '@core/modules/contacts/csv';
import { contactRank, extractEmails, type FoundEmail } from '@core/modules/contacts/emails';
import { apollo, getprospect, hunter, snov, tomba, type ProviderResult } from '@core/modules/contacts/providers';
import { createContactsRepository } from '@core/modules/contacts/repository';
import { crawlSite, guessDomain, PATTERN_INBOXES, type MxCheck } from '@core/modules/contacts/website';
import type { Http } from '@core/modules/jobs/http';
import { createJobsRepository } from '@core/modules/jobs/repository';
import { companyKey } from '@core/modules/jobs/text';
import type { createSettingsService } from '@core/modules/settings/service';

/** Paid or slow steps are not repeated for the same company within this window (unless forced). */
const LOOKUP_TTL_MS = 30 * 86_400_000;

type Deps = {
  http: Http;
  settings: Pick<ReturnType<typeof createSettingsService>, 'resolveProviderKeys'>;
  hasMx: MxCheck;
  sleep: (ms: number) => Promise<void>;
};

const PROVIDER_STEPS: Partial<Record<DiscoveryStepName, ProviderName>> = {
  hunter: 'hunter',
  tomba: 'tomba',
  snov: 'snov',
  apollo: 'apollo',
  getprospect: 'getprospect',
};

const sortContacts = (list: ContactView[]) =>
  [...list].sort((a, b) => contactRank(a) - contactRank(b) || a.email.localeCompare(b.email));

export function createContactsService(db: Db, deps: Deps) {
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

      for (const step of DISCOVERY_STEPS) {
        if (confident) {
          steps.push({ step, status: 'skipped', found: 0, note: 'a confident contact was already found' });
          continue;
        }
        if (step !== 'job_post' && recent.has(step)) {
          steps.push({ step, status: 'cached', found: recent.get(step) ?? 0, note: 'ran in the last 30 days' });
          continue;
        }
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
            else await save(step, await crawlSite(deps.http, domain, deps.sleep));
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
            else result = await getprospect(ctx, keys, domain!);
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

      return {
        companyId: job.companyId,
        company: job.company,
        domain,
        contacts: sortContacts(await repo.forCompany(userId, job.companyId)),
        steps,
      };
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
