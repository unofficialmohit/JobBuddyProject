import type { z } from 'zod';
import { fieldErrors } from '@mobile/api/client';

export type FormProps = { onDone?: () => void; submitLabel?: string };

/** Field messages from a zod check, keyed by path ("links.github"). */
export function zodErrors(error: z.ZodError | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error?.issues ?? []) out[issue.path.join('.')] ??= issue.message;
  return out;
}

/** Local check first, then the API's VALIDATION details for anything only the server knows. */
export const mergedErrors = (local: Record<string, string>, apiError: unknown) => ({
  ...fieldErrors(apiError),
  ...local,
});

/** "12" → 12, "" → null; anything else stays NaN so the schema reports it. */
export const toNumber = (s: string): number | null => (s.trim() === '' ? null : Number(s));
