import { resumeMatches, type Db } from '@jobbuddy/db';
import { and, desc, eq } from 'drizzle-orm';
import type { CoreConfig } from '@core/config';
import { createContactsService } from '@core/modules/contacts/service';
import { createMxCheck, type MxCheck } from '@core/modules/contacts/website';
import type { CompanySite } from '@core/modules/jobs/career-pages';
import { createHttp, type FetchLike } from '@core/modules/jobs/http';
import { startJobScheduler, type SchedulerOptions } from '@core/modules/jobs/scheduler';
import { createScraperClient } from '@core/modules/scraper/client';
import type { BrowserBridge } from '@core/modules/jobs/types';
import { createJobsService } from '@core/modules/jobs/service';
import { createOutreachEngine } from '@core/modules/outreach/engine';
import { createImapReader, type InboxReader } from '@core/modules/outreach/inbox';
import { createSmtpMailer, type Mailer } from '@core/modules/outreach/mailer';
import { startOutreachScheduler, type OutreachSchedulerOptions } from '@core/modules/outreach/scheduler';
import { createOutreachService } from '@core/modules/outreach/service';
import { createResumeService } from '@core/modules/profile/resume';
import { createLocks } from '@core/modules/scheduler/locks';
import { complete } from '@core/modules/ai/client';
import { listModels } from '@core/modules/ai/models';
import { matchResume } from '@core/modules/ai/tailor';
import type { AiProvider } from '@jobbuddy/shared';
import { parseResumeWithAi, parseResumeWithPatterns } from '@core/modules/ai/resume';
import type { DirectSendInput, EmailDetail, ResumeMatch, ResumeParseResult } from '@jobbuddy/shared';
import { createAuthService } from '@core/modules/auth/service';
import { createProfileService } from '@core/modules/profile/service';
import { createSettingsService } from '@core/modules/settings/service';
import { verifySmtp } from '@core/modules/settings/smtpCheck';
import { createSecretBox } from '@core/security/secrets';
import { AppError } from '@core/errors';

export type CoreDeps = {
  /** replaces global fetch for job sources (tests use a fixture fetch, never the network) */
  fetch?: FetchLike;
  log?: (msg: string) => void;
  /** a real browser the host lends to sources that need one (the phone app's hidden web view) */
  browser?: BrowserBridge;
  /** mail-server check for guessed inboxes (tests pass a fake) */
  hasMx?: MxCheck;
  /** replaces the shipped list of company sites that the background scan reads (tests pass a few) */
  companySites?: CompanySite[];
  /** waits between website requests and provider polls (tests pass a no-op) */
  sleep?: (ms: number) => Promise<void>;
  /** sends email (tests pass a fake that records messages) */
  mailer?: Mailer;
  /** reads the inbox for replies and bounces (tests pass a fake) */
  inbox?: InboxReader;
  /** the clock for sending windows and follow-up dates (tests move it) */
  now?: () => Date;
};

/** Wires every service to one database + config. Same call on laptop, hosted server and phone. */
export function createCore(db: Db, config: CoreConfig, deps: CoreDeps = {}) {
  const box = createSecretBox(config.encryptionKey);
  const settings = createSettingsService(db, box, config);
  const profile = createProfileService(db);
  const log = deps.log ?? (msg => console.log(`[jobs] ${msg}`));
  const http = createHttp({ fetch: deps.fetch });
  const resume = createResumeService(db);
  const scraper = config.scraper ? createScraperClient(config.scraper, { fetch: deps.fetch }) : null;
  const jobs = createJobsService(db, {
    http,
    scraper,
    browser: deps.browser,
    profile,
    settings,
    resume,
    log,
    sleep: deps.sleep,
    companySites: deps.companySites,
  });
  const contacts = createContactsService(db, {
    http,
    scraper,
    settings,
    hasMx: deps.hasMx ?? createMxCheck(http),
    sleep: deps.sleep ?? (ms => new Promise(r => setTimeout(r, ms))),
  });
  const outreach = createOutreachService(db, { http, settings, profile, resume, now: deps.now });
  const engine = createOutreachEngine(db, {
    settings,
    resume,
    mailer: deps.mailer ?? createSmtpMailer(),
    inbox: deps.inbox ?? createImapReader(),
    now: deps.now,
    log: msg => log(`[outreach] ${msg}`),
  });
  const locks = createLocks(db);
  return {
    auth: createAuthService(db, config),
    profile,
    settings,
    jobs,
    contacts,
    resume,
    outreach,
    engine,
    /** the optional Python worker client (null when SCRAPER_URL is not set) */
    scraper,
    startScheduler: (opts: SchedulerOptions = {}) => startJobScheduler(jobs, { log, ...opts }),
    startOutreachScheduler: (opts: OutreachSchedulerOptions = {}) =>
      startOutreachScheduler(engine, locks, { log: msg => log(`[outreach] ${msg}`), ...opts }),
    async testSmtp(userId: string) {
      const creds = await settings.getSmtpCredentials(userId);
      if (!creds) throw new Error('no smtp settings');
      await verifySmtp(creds);
    },
    /**
     * Reads the saved resume into profile fields for the user to check: with AI when it is set up,
     * else with patterns. Nothing is saved.
     */
    async parseResume(userId: string): Promise<ResumeParseResult> {
      const file = await resume.file(userId);
      if (!file) throw new AppError('NOT_FOUND', 'Upload your resume first.');
      if (!file.text.trim()) {
        throw new AppError('VALIDATION', 'The resume has no text. Upload it again with its text included.');
      }
      const ai = await settings.getAiCredentials(userId);
      return ai
        ? { data: await parseResumeWithAi(http, ai, file.text), source: 'ai' }
        : { data: parseResumeWithPatterns(file.text), source: 'patterns' };
    },
    /** Sends a tiny prompt with the saved AI settings; throws AI_FAILED with a readable reason. */
    /** Sends one prompt with the given provider and model (not yet saved), or the saved settings when none given. */
    async testAi(
      userId: string,
      draft: { provider?: AiProvider; model?: string; apiKey?: string } = {},
    ): Promise<{ reply: string }> {
      const saved = await settings.getAiCredentials(userId);
      let creds = saved;
      if (draft.provider && draft.model) {
        const apiKey = draft.apiKey ?? (saved?.provider === draft.provider ? saved.apiKey : undefined);
        if (!apiKey) throw new AppError('SETUP_REQUIRED', 'Enter an API key for this provider first.');
        creds = { provider: draft.provider, model: draft.model, apiKey };
      }
      if (!creds) throw new AppError('SETUP_REQUIRED', 'Turn on AI and save a provider, model and key first.');
      const reply = await complete(http, creds, {
        system: 'You are a connection test. Answer with one short word.',
        prompt: 'Reply with: OK',
        maxTokens: 20,
        timeoutMs: 30_000,
        retries: 0,
      });
      return { reply: reply.slice(0, 50) };
    },

    /** Reads one resume against one job with AI and lists what the resume is missing. Nothing is saved. */
    async resumeMatch(userId: string, jobId: string, resumeId: string): Promise<ResumeMatch> {
      const creds = await settings.getAiCredentials(userId);
      if (!creds) throw new AppError('SETUP_REQUIRED', 'Set up an AI provider in settings first.');
      const job = await jobs.get(userId, jobId);
      if (!(await resume.owns(userId, resumeId))) throw new AppError('NOT_FOUND', 'Resume not found');
      const file = await resume.file(userId, resumeId);
      if (!file?.text.trim())
        throw new AppError('VALIDATION', 'This resume has no readable text. Upload it again as a text PDF.');
      if (!job.description.trim()) throw new AppError('VALIDATION', 'This job has no description to compare against.');
      const result = await matchResume(http, creds, file.text, {
        title: job.title,
        company: job.company,
        description: job.description,
      });
      // only a successful answer gets here: it replaces the saved one for this job and resume
      const checkedAt = new Date();
      await db
        .insert(resumeMatches)
        .values({ userId, jobId, resumeId, result, checkedAt })
        .onConflictDoUpdate({
          target: [resumeMatches.userId, resumeMatches.jobId, resumeMatches.resumeId],
          set: { result, checkedAt },
        });
      return { resumeId, ...result, checkedAt: checkedAt.toISOString() };
    },

    /** The saved resume matches for one job, one per resume, newest first. */
    async resumeMatches(userId: string, jobId: string): Promise<ResumeMatch[]> {
      const rows = await db
        .select()
        .from(resumeMatches)
        .where(and(eq(resumeMatches.userId, userId), eq(resumeMatches.jobId, jobId)))
        .orderBy(desc(resumeMatches.checkedAt));
      return rows.map(r => ({ resumeId: r.resumeId, ...r.result, checkedAt: r.checkedAt.toISOString() }));
    },

    /** Sends one email for a job now, outside any campaign, and returns it as saved. */
    async sendJobEmail(userId: string, jobId: string, input: DirectSendInput): Promise<EmailDetail> {
      const { row, attach } = await outreach.directEmail(userId, jobId, input);
      const id = await engine.sendDirect(userId, row, attach);
      return outreach.get(userId, id);
    },

    /** Models the provider offers for this key: the typed one, else the saved one for that provider. */
    async listAiModels(userId: string, provider: AiProvider, apiKey?: string): Promise<{ models: string[] }> {
      let key = apiKey;
      if (!key) {
        const creds = await settings.getAiCredentials(userId);
        if (creds?.provider === provider) key = creds.apiKey;
      }
      if (!key) return { models: [] };
      return { models: await listModels(http, provider, key) };
    },
  };
}

export type Core = ReturnType<typeof createCore>;
