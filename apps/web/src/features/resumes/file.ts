import type { ResumeUpload } from '@jobbuddy/shared';
import { pdfText, toBase64 } from '@web/lib/pdf-text';
import { tx } from '@web/i18n';

const MAX_BYTES = 2 * 1024 * 1024;

/** Why a picked file cannot be a resume; null when it can. */
export function resumeFileProblem(file: File): string | null {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) return tx('settings.resume.notPdf');
  return file.size > MAX_BYTES ? tx('settings.resume.tooBig') : null;
}

/** The picked PDF as the API takes it, with its text read in the browser. */
export async function readResumeFile(file: File): Promise<ResumeUpload> {
  const bytes = await file.arrayBuffer();
  const text = await pdfText(bytes).catch(() => '');
  return { fileName: file.name, contentBase64: toBase64(bytes), ...(text ? { text } : {}) };
}
