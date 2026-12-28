import { and, desc, eq } from 'drizzle-orm';
import { jobMatches, resumeMatches, resumes, type Db } from '@jobbuddy/db';
import type { JobResume, OptimizedResume, ResumeMatch, ResumeNotes, ResumeUpload } from '@jobbuddy/shared';
import { AppError } from '@core/errors';
import type { AiCredentials } from '@core/modules/ai/client';
import type { AiJsonProblem } from '@core/modules/ai/json';
import { optimizeResume, promptForOtherAi, writeAdvice, type OptimizeInput } from '@core/modules/ai/optimize';
import { matchResume } from '@core/modules/ai/tailor';
import type { Http } from '@core/modules/jobs/http';
import type { JobsService } from '@core/modules/jobs/service';
import { readResumePdf, toResumeView, type ResumeService } from '@core/modules/profile/resume';
import { resumePdf } from '@core/modules/profile/resume-pdf';
import type { createProfileService } from '@core/modules/profile/service';
import type { createSettingsService } from '@core/modules/settings/service';

type Deps = {
  http: Http;
  settings: Pick<ReturnType<typeof createSettingsService>, 'getAiCredentials'>;
  profile: Pick<ReturnType<typeof createProfileService>, 'get'>;
  jobs: Pick<JobsService, 'get'>;
  resume: Pick<ResumeService, 'file' | 'owns'>;
};

/** Countries whose printers use Letter paper instead of A4. */
const LETTER_COUNTRIES = ['us', 'ca'];

const pdfName = (person: string, title: string) =>
  `${`${person} - ${title}`
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100)}.pdf`;

/**
 * The resume of one job: which one is sent for it, one made for it alone (uploaded, or written by the AI), and how
 * well a resume fits its posting.
 */
export function createJobResumeService(db: Db, deps: Deps) {
  const ofJob = (userId: string, jobId: string) => and(eq(jobMatches.userId, userId), eq(jobMatches.jobId, jobId));
  const ownOf = (userId: string, jobId: string) => and(eq(resumes.userId, userId), eq(resumes.jobId, jobId));

  async function requireAi(userId: string) {
    const creds = await deps.settings.getAiCredentials(userId);
    if (!creds) throw new AppError('SETUP_REQUIRED', 'Set up an AI provider in settings first.');
    return creds;
  }

  /** The resume text and the posting, both needed by every AI call here. */
  async function material(userId: string, jobId: string, resumeId: string) {
    const job = await deps.jobs.get(userId, jobId);
    if (!(await deps.resume.owns(userId, resumeId, jobId))) throw new AppError('NOT_FOUND', 'Resume not found');
    const file = await deps.resume.file(userId, resumeId);
    if (!file?.text.trim())
      throw new AppError('VALIDATION', 'This resume has no readable text. Upload it again as a text PDF.');
    if (!job.description.trim()) throw new AppError('VALIDATION', 'This job has no description to compare against.');
    return {
      resumeText: file.text,
      job: { title: job.title, company: job.company, description: job.description },
    };
  }

  /** The saved checks for one job, one per resume, newest first. */
  async function savedChecks(userId: string, jobId: string): Promise<ResumeMatch[]> {
    const rows = await db
      .select()
      .from(resumeMatches)
      .where(and(eq(resumeMatches.userId, userId), eq(resumeMatches.jobId, jobId)))
      .orderBy(desc(resumeMatches.checkedAt));
    return rows.map(r => ({ resumeId: r.resumeId, ...r.result, checkedAt: r.checkedAt.toISOString() }));
  }

  /** What rewriting this resume for this job starts from: both texts and what the last check found. */
  async function inputFor(userId: string, jobId: string, resumeId: string): Promise<OptimizeInput> {
    const [texts, checks] = await Promise.all([material(userId, jobId, resumeId), savedChecks(userId, jobId)]);
    return { ...texts, match: checks.find(c => c.resumeId === resumeId) ?? null };
  }

  /** The prompt for another AI. With `creds` the user's own AI says what to change, else the last check does. */
  async function promptFor(input: OptimizeInput, creds: AiCredentials | null): Promise<string> {
    const advice = creds ? await writeAdvice(deps.http, creds, input).catch(() => '') : '';
    return promptForOtherAi(input, advice);
  }

  /** Saves a resume for this job alone, in place of an earlier one, and picks it for the job. */
  async function replaceOwn(
    userId: string,
    jobId: string,
    pdf: Awaited<ReturnType<typeof readResumePdf>>,
    notes: ResumeNotes | null,
  ): Promise<void> {
    await db.transaction(async tx => {
      await tx.delete(resumes).where(ownOf(userId, jobId));
      const name = pdf.fileName.replace(/\.pdf$/i, '');
      const [saved] = await tx
        .insert(resumes)
        .values({ userId, jobId, name, ...pdf, notes })
        .returning({ id: resumes.id });
      await tx.update(jobMatches).set({ resumeId: saved!.id }).where(ofJob(userId, jobId));
    });
  }

  return {
    async get(userId: string, jobId: string): Promise<JobResume> {
      const [[match], [own]] = await Promise.all([
        db.select({ resumeId: jobMatches.resumeId }).from(jobMatches).where(ofJob(userId, jobId)).limit(1),
        db.select().from(resumes).where(ownOf(userId, jobId)).limit(1),
      ]);
      if (!match) throw new AppError('NOT_FOUND', 'Job not found');
      return { chosenId: match.resumeId, own: own ? { ...toResumeView(own), notes: own.notes } : null };
    },

    /** Picks the resume to send for this job; null goes back to the campaign's or the default one. */
    async pick(userId: string, jobId: string, resumeId: string | null): Promise<JobResume> {
      if (resumeId && !(await deps.resume.owns(userId, resumeId, jobId)))
        throw new AppError('NOT_FOUND', 'Resume not found');
      await db.update(jobMatches).set({ resumeId }).where(ofJob(userId, jobId));
      return this.get(userId, jobId);
    },

    async upload(userId: string, jobId: string, input: ResumeUpload): Promise<JobResume> {
      await this.get(userId, jobId); // the job must be in the user's list
      await replaceOwn(userId, jobId, await readResumePdf(input), null);
      return this.get(userId, jobId);
    },

    /** Deletes the resume made for this job; the job goes back to the usual one. */
    async remove(userId: string, jobId: string): Promise<JobResume> {
      await db.delete(resumes).where(ownOf(userId, jobId));
      return this.get(userId, jobId);
    },

    /** Reads one resume against one job with AI and lists what the resume is missing. The last result is kept. */
    async check(userId: string, jobId: string, resumeId: string): Promise<ResumeMatch> {
      const creds = await requireAi(userId);
      const { resumeText, job } = await material(userId, jobId, resumeId);
      const result = await matchResume(deps.http, creds, resumeText, job);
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

    checks: savedChecks,

    /**
     * Writes a resume for this job from one of the user's, saves it as the job's own and picks it. When the AI cannot
     * do that, the answer is a prompt to paste into another AI instead of an error.
     */
    async optimize(userId: string, jobId: string, resumeId: string): Promise<OptimizedResume> {
      const creds = await requireAi(userId);
      const input = await inputFor(userId, jobId, resumeId);
      const profile = await deps.profile.get(userId);
      try {
        const { doc, notes } = await optimizeResume(deps.http, creds, input);
        const pdf = await resumePdf(doc, LETTER_COUNTRIES.includes(profile?.country ?? '') ? 'LETTER' : 'A4');
        const file = await readResumePdf({
          fileName: pdfName(doc.name, input.job.title),
          contentBase64: pdf.toString('base64'),
        });
        await replaceOwn(userId, jobId, file, notes);
        return { made: true, resume: await this.get(userId, jobId) };
      } catch (err) {
        if (!(err instanceof AppError)) throw err;
        // a model that answers, only not with a usable resume, can still write the prompt; one that cannot be
        // reached is not asked again
        const answers = err.code === 'VALIDATION' || !!(err.details as { ai?: AiJsonProblem } | undefined)?.ai;
        return { made: false, reason: err.message, prompt: await promptFor(input, answers ? creds : null) };
      }
    },

    /** A prompt to make the resume with another AI. The user's own AI writes it when it is set up. */
    async prompt(userId: string, jobId: string, resumeId: string): Promise<string> {
      return promptFor(await inputFor(userId, jobId, resumeId), await deps.settings.getAiCredentials(userId));
    },
  };
}
