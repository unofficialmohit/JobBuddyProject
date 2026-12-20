import { AppError } from '@core/errors';
import { completeAnswer, type AiCredentials, type CompletionRequest } from '@core/modules/ai/client';
import type { Http } from '@core/modules/jobs/http';

/*
 * JSON answers from a model. The provider is asked for JSON mode, code fences are stripped, and when an answer
 * cannot be used the error says why in a fixed JSON shape (error.details), so it can be tracked:
 *   { kind: 'cut_off' | 'no_json' | 'invalid_json' | 'model_error' | 'schema', reason, start, end, issues? }
 */

export type AiJsonProblem = {
  kind: 'cut_off' | 'no_json' | 'invalid_json' | 'model_error' | 'schema';
  /** what went wrong, for logs and support */
  reason: string;
  /** the first and last characters of the answer, to see where it went wrong */
  start: string;
  end: string;
  /** schema problems: which fields and why */
  issues?: { path: string; message: string }[];
};

const MESSAGES: Record<AiJsonProblem['kind'], string> = {
  cut_off: 'The AI answer was cut off before it finished. Try again, or pick a model with a longer answer limit.',
  no_json: 'The AI did not answer with JSON. Try again or pick another model.',
  invalid_json: 'The AI answer was not valid JSON. Try again or pick another model.',
  model_error: 'The AI could not do this',
  schema: 'The AI answer was missing some fields. Try again or pick another model.',
};

/** Throws AI_FAILED with the problem as JSON details (and logs it). */
export function aiJsonError(problem: Omit<AiJsonProblem, 'start' | 'end'>, text: string): AppError {
  const full: AiJsonProblem = { ...problem, start: text.slice(0, 200), end: text.slice(-200) };
  console.warn(`[ai] unusable JSON answer: ${JSON.stringify(full)}`);
  const message =
    problem.kind === 'model_error' ? `${MESSAGES.model_error}: ${problem.reason}` : MESSAGES[problem.kind];
  return new AppError('AI_FAILED', message, undefined, { ai: full });
}

/** The JSON object in a model's answer: code fences and text around it are dropped. */
function extractJson(text: string): unknown {
  const unfenced = text.replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '');
  const start = unfenced.indexOf('{');
  const end = unfenced.lastIndexOf('}');
  if (start < 0 || end <= start) throw aiJsonError({ kind: 'no_json', reason: 'no {...} object in the answer' }, text);
  let parsed: unknown;
  try {
    parsed = JSON.parse(unfenced.slice(start, end + 1));
  } catch (err) {
    throw aiJsonError({ kind: 'invalid_json', reason: err instanceof Error ? err.message : String(err) }, text);
  }
  // the prompt lets the model refuse in JSON: {"error": "why"}
  const refusal = (parsed as { error?: unknown } | null)?.error;
  if (typeof refusal === 'string' && refusal.trim()) {
    throw aiJsonError({ kind: 'model_error', reason: refusal.trim().slice(0, 300) }, text);
  }
  return parsed;
}

/** A completion whose answer must be one JSON object (JSON mode on where the provider has it). */
export async function completeJson(http: Http, creds: AiCredentials, req: CompletionRequest): Promise<unknown> {
  const { text, cutOff } = await completeAnswer(http, creds, { ...req, json: true });
  try {
    return extractJson(text);
  } catch (err) {
    // an answer stopped at the token limit is the likely cause: say that instead of "invalid JSON"
    if (cutOff && !(err instanceof AppError && (err.details as { ai?: AiJsonProblem })?.ai?.kind === 'model_error')) {
      throw aiJsonError({ kind: 'cut_off', reason: `stopped at the ${req.maxTokens ?? 400} token limit` }, text);
    }
    throw err;
  }
}

/** Zod issues as tracked fields. */
export const schemaIssues = (issues: readonly { path: readonly PropertyKey[]; message: string }[]) =>
  issues.slice(0, 10).map(i => ({ path: i.path.map(String).join('.') || '(root)', message: i.message }));
