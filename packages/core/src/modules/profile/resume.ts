import { and, desc, eq } from 'drizzle-orm';
import { resumes, type Db } from '@jobbuddy/db';
import type { ResumeUpload, ResumeView } from '@jobbuddy/shared';
import { AppError } from '@core/errors';

const MAX_BYTES = 5 * 1024 * 1024;

/** One primary resume per user: a PDF, attached to emails when a campaign asks for it. */
export function createResumeService(db: Db) {
  async function primary(userId: string) {
    const [row] = await db
      .select()
      .from(resumes)
      .where(and(eq(resumes.userId, userId), eq(resumes.isPrimary, true)))
      .orderBy(desc(resumes.createdAt))
      .limit(1);
    return row ?? null;
  }

  const toView = (r: typeof resumes.$inferSelect): ResumeView => ({
    fileName: r.fileName,
    sizeBytes: r.sizeBytes,
    publicLink: r.publicLink,
    hasText: r.text.trim().length > 0,
    createdAt: r.createdAt.toISOString(),
  });

  return {
    async get(userId: string): Promise<ResumeView | null> {
      const row = await primary(userId);
      return row ? toView(row) : null;
    },

    /** Replaces the primary resume. Input must already be validated with resumeUploadSchema. */
    async save(userId: string, input: ResumeUpload): Promise<ResumeView> {
      const bytes = Buffer.from(input.contentBase64, 'base64');
      if (bytes.length > MAX_BYTES) throw new AppError('VALIDATION', 'The resume must be 5 MB or smaller.');
      if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') {
        throw new AppError('VALIDATION', 'The resume must be a PDF file.');
      }
      const fileName = /\.pdf$/i.test(input.fileName) ? input.fileName : `${input.fileName}.pdf`;
      const row = await db.transaction(async tx => {
        await tx.delete(resumes).where(eq(resumes.userId, userId));
        const [saved] = await tx
          .insert(resumes)
          .values({
            userId,
            fileName,
            mimeType: 'application/pdf',
            sizeBytes: bytes.length,
            contentBase64: bytes.toString('base64'),
            text: input.text?.trim() ?? '',
            publicLink: input.publicLink ?? null,
            isPrimary: true,
          })
          .returning();
        return saved!;
      });
      return toView(row);
    },

    /** The file and text, for attachments and the AI opener. */
    async file(
      userId: string,
    ): Promise<{ fileName: string; content: Buffer; text: string; publicLink: string | null } | null> {
      const row = await primary(userId);
      return row
        ? {
            fileName: row.fileName,
            content: Buffer.from(row.contentBase64, 'base64'),
            text: row.text,
            publicLink: row.publicLink,
          }
        : null;
    },
  };
}

export type ResumeService = ReturnType<typeof createResumeService>;
