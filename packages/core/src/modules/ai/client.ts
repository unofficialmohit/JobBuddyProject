import type { AiProvider } from '@jobbuddy/shared';
import { AppError } from '@core/errors';
import { HttpError, type Http } from '@core/modules/jobs/http';

/*
 * One text-completion call for every supported AI provider, over plain HTTPS (no SDKs: the server is bundled into the phone app).
 * The user brings their own key and picks the model in settings.
 */

export type AiCredentials = { provider: AiProvider; model: string; apiKey: string };
export type CompletionRequest = {
  system: string;
  prompt: string;
  maxTokens?: number;
  /** ask the provider for a JSON-only answer (JSON mode) where its API has one */
  json?: boolean;
  /** give up sooner than the default (connection test) */
  timeoutMs?: number;
  retries?: number;
};

/** OpenAI-style chat completion endpoints */
const CHAT_URLS: Partial<Record<AiProvider, string>> = {
  openai: 'https://api.openai.com/v1/chat/completions',
  groq: 'https://api.groq.com/openai/v1/chat/completions',
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
  mistral: 'https://api.mistral.ai/v1/chat/completions',
  deepseek: 'https://api.deepseek.com/chat/completions',
};

/** Claude models that take the server-side fallback on a refusal */
const CLAUDE_FALLBACK_MODELS = new Set([
  'claude-fable-5-2',
  'claude-fable-5-1',
  'claude-opus-5-5',
  'claude-opus-5',
  'claude-sonnet-5-5',
]);

const AI_TIMEOUT_MS = 60_000;

type ChatResponse = { choices?: { message?: { content?: string | null }; finish_reason?: string | null }[] };
type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
};
type ClaudeResponse = {
  content?: { type: string; text?: string }[];
  stop_reason?: string;
};

/** The answer, and whether the provider stopped it at the token limit (cut off mid-way). */
type Answer = { text: string; cutOff: boolean };

async function call(http: Http, creds: AiCredentials, req: CompletionRequest): Promise<Answer> {
  const maxTokens = req.maxTokens ?? 400;
  const init = {
    timeoutMs: req.timeoutMs ?? AI_TIMEOUT_MS,
    ...(req.retries !== undefined ? { retries: req.retries } : {}),
  };

  if (creds.provider === 'claude') {
    const body: Record<string, unknown> = {
      model: creds.model,
      // thinking counts toward max_tokens on current models; keep room so the answer is not cut off
      max_tokens: Math.max(maxTokens, 2000),
      system: req.system,
      messages: [{ role: 'user', content: req.prompt }],
      output_config: { effort: 'low' },
    };
    const headers: Record<string, string> = { 'x-api-key': creds.apiKey, 'anthropic-version': '2026-10-21' };
    if (CLAUDE_FALLBACK_MODELS.has(creds.model)) {
      body.fallbacks = 'default';
      headers['anthropic-beta'] = 'server-side-fallback-2026-07-01';
    }
    const res = await http.postJson<ClaudeResponse>('https://api.anthropic.com/v1/messages', body, {
      ...init,
      headers,
    });
    if (res.stop_reason === 'refusal') throw new AppError('AI_FAILED', 'The AI declined to write this text.');
    const text = (res.content ?? [])
      .filter(b => b.type === 'text')
      .map(b => b.text ?? '')
      .join('');
    return { text, cutOff: res.stop_reason === 'max_tokens' };
  }

  if (creds.provider === 'gemini') {
    const res = await http.postJson<GeminiResponse>(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(creds.model)}:generateContent`,
      {
        systemInstruction: { parts: [{ text: req.system }] },
        contents: [{ role: 'user', parts: [{ text: req.prompt }] }],
        generationConfig: {
          maxOutputTokens: Math.max(maxTokens, 1000),
          ...(req.json ? { responseMimeType: 'application/json' } : {}),
        },
      },
      { ...init, headers: { 'x-goog-api-key': creds.apiKey } },
    );
    if (res.promptFeedback?.blockReason) throw new AppError('AI_FAILED', 'The AI declined to write this text.');
    const c = res.candidates?.[0];
    return {
      text: (c?.content?.parts ?? []).map(p => p.text ?? '').join(''),
      cutOff: c?.finishReason === 'MAX_TOKENS',
    };
  }

  const url = CHAT_URLS[creds.provider];
  if (!url) throw new AppError('VALIDATION', `Unknown AI provider: ${creds.provider}`);
  const res = await http.postJson<ChatResponse>(
    url,
    {
      model: creds.model,
      messages: [
        { role: 'system', content: req.system },
        { role: 'user', content: req.prompt },
      ],
      // OpenAI's newer models only take max_completion_tokens; the others take max_tokens
      ...(creds.provider === 'openai' ? { max_completion_tokens: maxTokens * 4 } : { max_tokens: maxTokens }),
      // JSON mode: every OpenAI-style API here takes it (OpenRouter drops it for models that do not)
      ...(req.json ? { response_format: { type: 'json_object' } } : {}),
    },
    { ...init, headers: { authorization: `Bearer ${creds.apiKey}` } },
  );
  const choice = res.choices?.[0];
  return { text: choice?.message?.content ?? '', cutOff: choice?.finish_reason === 'length' };
}

/** The provider's own explanation from an error body ({"error": {"message": "..."}} on every supported API). */
function providerReason(detail: string | undefined): string | null {
  if (!detail) return null;
  try {
    const body = JSON.parse(detail) as { error?: { message?: unknown } | string; message?: unknown };
    const msg = typeof body.error === 'string' ? body.error : (body.error?.message ?? body.message);
    return typeof msg === 'string' && msg.trim() ? msg.trim().slice(0, 300) : null;
  } catch {
    return null;
  }
}

/** Maps a failed AI call to an AI_FAILED error with a readable message. */
export function aiError(err: unknown, creds: AiCredentials): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof HttpError) {
    const hint =
      err.status === 401 || err.status === 403
        ? 'The AI provider rejected the API key.'
        : err.status === 404
          ? `The AI provider does not know the model "${creds.model}".`
          : err.status === 402
            ? 'The AI provider says this account is out of credit for this request. Add credit, or pick a cheaper or free model in Settings → AI.'
            : err.status === 429
              ? 'The AI provider is rate limiting this key. Try again later.'
              : `The AI provider answered HTTP ${err.status}.`;
    const reason = providerReason(err.detail);
    return new AppError('AI_FAILED', reason ? `${hint} (${reason})` : hint, undefined, { status: err.status });
  }
  if (err instanceof Error && err.name === 'TimeoutError')
    return new AppError('AI_FAILED', `The model "${creds.model}" did not answer in time. Try another model.`);
  return new AppError('AI_FAILED', 'Could not reach the AI provider.', undefined, {
    reason: err instanceof Error ? err.message.slice(0, 200) : String(err),
  });
}

/** Sends one prompt and returns the reply text. Errors come back as AI_FAILED with a readable message. */
export async function complete(http: Http, creds: AiCredentials, req: CompletionRequest): Promise<string> {
  return (await completeAnswer(http, creds, req)).text;
}

/** Like complete(), and also says whether the answer was cut off at the token limit. */
export async function completeAnswer(http: Http, creds: AiCredentials, req: CompletionRequest): Promise<Answer> {
  const started = Date.now();
  const tag = `[ai] ${creds.provider}/${creds.model}`;
  try {
    const answer = await call(http, creds, req);
    const text = answer.text.trim();
    // the whole reply goes to Settings → System logs, so the user can see what each request answered
    console.log(
      `${tag} ${Date.now() - started} ms${answer.cutOff ? ' (cut off at the token limit)' : ''} → ${text || '(empty answer)'}`,
    );
    if (!text) throw new AppError('AI_FAILED', 'The AI returned an empty answer.');
    return { text, cutOff: answer.cutOff };
  } catch (err) {
    const failed = aiError(err, creds);
    if (!(err instanceof AppError)) console.warn(`${tag} ${Date.now() - started} ms → failed: ${failed.message}`);
    throw failed;
  }
}
