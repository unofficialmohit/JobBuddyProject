import { and, asc, desc, eq, isNull, ne, or } from 'drizzle-orm';
import { resumes, type Db } from '@jobbuddy/db';
import type { ResumeCreate, ResumeUpload, ResumeView } from '@jobbuddy/shared';
import { AppError } from '@core/errors';
import { pdfText } from '@core/modules/profile/pdf-text';

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_RESUMES = 20;

export type ResumeFile = {
  id: string;
  name: string;
  fileName: string;
  content: Buffer;
  text: string;
  publicLink: string | null;
};

type ResumeRow = typeof resumes.$inferSelect;

/** The PDF's text, or '' when it has none or cannot be read (a scan, a broken file). */
async function textOf(bytes: Buffer): Promise<string> {
  try {
    return (await pdfText(bytes)).slice(0, 50_000);
  } catch {
    return '';
  }
}

export const toResumeView = (r: ResumeRow): ResumeView => ({
  id: r.id,
  name: r.name || r.fileName,
  isDefault: r.isPrimary,
  fileName: r.fileName,
  sizeBytes: r.sizeBytes,
  publicLink: r.publicLink,
  hasText: r.text.trim().length > 0,
  createdAt: r.createdAt.toISOString(),
});

/** Checks an uploaded PDF and reads its text: the columns of its row. */
export async function readResumePdf(input: ResumeUpload) {
  const bytes = Buffer.from(input.contentBase64, 'base64');
  if (bytes.length > MAX_BYTES) throw new AppError('VALIDATION', 'The resume must be 2 MB or smaller.');
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') {
    throw new AppError('VALIDATION', 'The resume must be a PDF file.');
  }
  const fileName = /\.pdf$/i.test(input.fileName) ? input.fileName : `${input.fileName}.pdf`;
  return {
    fileName,
    mimeType: 'application/pdf',
    sizeBytes: bytes.length,
    contentBase64: bytes.toString('base64'),
    // the phone sends no text: read it here
    text: input.text?.trim() || (await textOf(bytes)),
    publicLink: input.publicLink ?? null,
  };
}

/**
 * A user's PDF resumes: one is the default, and each campaign may pick its own. Resumes made for one job
 * (see job-resume.ts) share the table but are not part of this list.
 */
export function createResumeService(db: Db) {
  const mine = (userId: string) => and(eq(resumes.userId, userId), isNull(resumes.jobId));
  const owned = (userId: string, id: string) => and(eq(resumes.userId, userId), eq(resumes.id, id));

  async function defaultRow(userId: string) {
    const [row] = await db
      .select()
      .from(resumes)
      .where(and(mine(userId), eq(resumes.isPrimary, true)))
      .orderBy(desc(resumes.createdAt))
      .limit(1);
    return row ?? null;
  }

  /** One resume of the user's list; resumes made for a job cannot be renamed, deleted or made the default. */
  async function listedRow(userId: string, id: string) {
    const [row] = await db
      .select()
      .from(resumes)
      .where(and(mine(userId), eq(resumes.id, id)))
      .limit(1);
    if (!row) throw new AppError('NOT_FOUND', 'Resume not found');
    return row;
  }

  /**
   * A row with its text: resumes uploaded from the phone before the server read PDFs have none, so it is read now
   * and saved, once.
   */
  async function withText(row: ResumeRow): Promise<ResumeRow> {
    if (row.text.trim()) return row;
    const text = await textOf(Buffer.from(row.contentBase64, 'base64'));
    if (!text) return row;
    await db.update(resumes).set({ text }).where(eq(resumes.id, row.id));
    return { ...row, text };
  }

  const fileOf = (r: ResumeRow): ResumeFile => ({
    id: r.id,
    name: r.name || r.fileName,
    fileName: r.fileName,
    content: Buffer.from(r.contentBase64, 'base64'),
    text: r.text,
    publicLink: r.publicLink,
  });

  return {
    async list(userId: string): Promise<ResumeView[]> {
      const rows = await db
        .select()
        .from(resumes)
        .where(mine(userId))
        .orderBy(desc(resumes.isPrimary), asc(resumes.createdAt));
      return (await Promise.all(rows.map(withText))).map(toResumeView);
    },

    /** The default resume (what the single-resume screens and the setup wizard show). */
    async get(userId: string): Promise<ResumeView | null> {
      const row = await defaultRow(userId);
      return row ? toResumeView(row) : null;
    },

    /** Adds a resume. The first one becomes the default. */
    async add(userId: string, input: ResumeCreate): Promise<ResumeView> {
      const pdf = await readResumePdf(input);
      const name = input.name?.trim() || pdf.fileName.replace(/\.pdf$/i, '');
      const row = await db.transaction(async tx => {
        const existing = await tx.select({ id: resumes.id }).from(resumes).where(mine(userId));
        if (existing.length >= MAX_RESUMES) {
          throw new AppError('VALIDATION', `You can keep up to ${MAX_RESUMES} resumes.`);
        }
        const [saved] = await tx
          .insert(resumes)
          .values({ userId, name, ...pdf, isPrimary: existing.length === 0 })
          .returning();
        return saved!;
      });
      return toResumeView(row);
    },

    /** Replaces the default resume's file (or creates it): what the older single-resume endpoint does. */
    async save(userId: string, input: ResumeUpload): Promise<ResumeView> {
      const pdf = await readResumePdf(input);
      const current = await defaultRow(userId);
      if (!current) return this.add(userId, input);
      const [saved] = await db.update(resumes).set(pdf).where(owned(userId, current.id)).returning();
      return toResumeView(saved!);
    },

    async rename(userId: string, id: string, name: string): Promise<ResumeView> {
      await listedRow(userId, id);
      const [saved] = await db.update(resumes).set({ name: name.trim() }).where(owned(userId, id)).returning();
      return toResumeView(saved!);
    },

    async setDefault(userId: string, id: string): Promise<ResumeView> {
      await listedRow(userId, id);
      const row = await db.transaction(async tx => {
        await tx
          .update(resumes)
          .set({ isPrimary: false })
          .where(and(eq(resumes.userId, userId), ne(resumes.id, id)));
        const [saved] = await tx.update(resumes).set({ isPrimary: true }).where(owned(userId, id)).returning();
        return saved!;
      });
      return toResumeView(row);
    },

    /**
     * Deletes a resume. Campaigns and jobs that used it fall back to the default; deleting the default promotes the
     * newest.
     */
    async remove(userId: string, id: string): Promise<void> {
      const row = await listedRow(userId, id);
      await db.transaction(async tx => {
        await tx.delete(resumes).where(owned(userId, id));
        if (!row.isPrimary) return;
        const [next] = await tx
          .select({ id: resumes.id })
          .from(resumes)
          .where(mine(userId))
          .orderBy(desc(resumes.createdAt))
          .limit(1);
        if (next) await tx.update(resumes).set({ isPrimary: true }).where(owned(userId, next.id));
      });
    },

    /** Whether the user may pick this resume: one of their list or, for a job, the one made for that job. */
    async owns(userId: string, id: string, jobId?: string): Promise<boolean> {
      const usable = or(isNull(resumes.jobId), jobId ? eq(resumes.jobId, jobId) : undefined);
      const [row] = await db
        .select({ id: resumes.id })
        .from(resumes)
        .where(and(owned(userId, id), usable))
        .limit(1);
      return !!row;
    },

    /** The PDF of one resume, for previewing. */
    async fileById(userId: string, id: string): Promise<ResumeFile> {
      const [row] = await db.select().from(resumes).where(owned(userId, id)).limit(1);
      if (!row) throw new AppError('NOT_FOUND', 'Resume not found');
      return fileOf(row);
    },

    /**
     * The file and text, for attachments, links and the AI opener: the given resume when it is the user's,
     * else the default one.
     */
    async file(userId: string, resumeId?: string | null): Promise<ResumeFile | null> {
      if (resumeId) {
        const [row] = await db.select().from(resumes).where(owned(userId, resumeId)).limit(1);
        if (row) return fileOf(await withText(row));
      }
      const row = await defaultRow(userId);
      return row ? fileOf(await withText(row)) : null;
    },
  };
}

export type ResumeService = ReturnType<typeof createResumeService>;
