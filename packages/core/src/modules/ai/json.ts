import { AppError } from '@core/errors';
import { complete, type AiCredentials, type CompletionRequest } from '@core/modules/ai/client';
import type { Http } from '@core/modules/jobs/http';

/** The first JSON object in a model's answer (models sometimes wrap it in a code fence or a sentence). */
function extractJson(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new AppError('AI_FAILED', 'The AI did not answer with JSON.');
  try {
    return JSON.parse(text.slice(start, end + 1)) as unknown;
  } catch {
    throw new AppError('AI_FAILED', 'The AI answer was not valid JSON.');
  }
}

/** A completion whose answer must be one JSON object. */
export async function completeJson(http: Http, creds: AiCredentials, req: CompletionRequest): Promise<unknown> {
  return extractJson(await complete(http, creds, req));
}
