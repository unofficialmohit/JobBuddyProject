import { z } from 'zod';
import type { ResumeView } from '@shared/outreach';

/* A resume for one job: picked from the user's resumes, uploaded for the job, or written for it by the AI. */

/** What the AI did when it wrote a resume for one job. */
export type ResumeNotes = {
  /** what it changed */
  changes: string[];
  /** things in the new resume that the one it started from does not say, for the user to check */
  check: string[];
  /** what the posting asks for that the resume does not show, so it was left out */
  missing: string[];
};

export type JobResume = {
  /** the resume picked for this job; null: the campaign's own, else the default one */
  chosenId: string | null;
  /** the resume made or uploaded for this job only; it is not in the user's list of resumes */
  own: (ResumeView & { notes: ResumeNotes | null }) | null;
};

/** Pick a resume for one job; null goes back to the usual one. */
export const jobResumePickSchema = z.object({ resumeId: z.uuid().nullable() });

/** Write a resume for one job, starting from this one. */
export const optimizeResumeSchema = z.object({ resumeId: z.uuid() });

/** The new resume, or, when the AI could not write one, a prompt to paste into another AI. */
export type OptimizedResume = { made: true; resume: JobResume } | { made: false; reason: string; prompt: string };
