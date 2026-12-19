import type { AiProvider } from '@jobbuddy/shared';
import { AppError } from '@core/errors';
import { HttpError, type Http } from '@core/modules/jobs/http';

/*
 * One text-completion call for every supported AI provider, over plain HTTPS (no SDKs: the phone runs Node 18).
 * The user brings their own key and picks the model in settings.
 */

export type AiCredentials = { provider: AiProvider; model: string; apiKey: string };
export type CompletionRequest = { system: string; prompt: string; maxTokens?: number };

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

type ChatResponse = { choices?: { message?: { content?: string | null } }[] };
type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
};
type ClaudeResponse = {
  content?: { type: string; text?: string }[];
  stop_reason?: string;
};

async function call(http: Http, creds: AiCredentials, req: CompletionRequest): Promise<string> {
  const maxTokens = req.maxTokens ?? 400;
  const init = { timeoutMs: AI_TIMEOUT_MS };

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
    return (res.content ?? [])
      .filter(b => b.type === 'text')
      .map(b => b.text ?? '')
      .join('');
  }

  if (creds.provider === 'gemini') {
    const res = await http.postJson<GeminiResponse>(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(creds.model)}:generateContent`,
      {
        systemInstruction: { parts: [{ text: req.system }] },
        contents: [{ role: 'user', parts: [{ text: req.prompt }] }],
        generationConfig: { maxOutputTokens: Math.max(maxTokens, 1000) },
      },
      { ...init, headers: { 'x-goog-api-key': creds.apiKey } },
    );
    if (res.promptFeedback?.blockReason) throw new AppError('AI_FAILED', 'The AI declined to write this text.');
    return (res.candidates?.[0]?.content?.parts ?? []).map(p => p.text ?? '').join('');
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
    },
    { ...init, headers: { authorization: `Bearer ${creds.apiKey}` } },
  );
  return res.choices?.[0]?.message?.content ?? '';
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
          : err.status === 429
            ? 'The AI provider is rate limiting this key. Try again later.'
            : `The AI provider answered HTTP ${err.status}.`;
    return new AppError('AI_FAILED', hint, undefined, { status: err.status });
  }
  return new AppError('AI_FAILED', 'Could not reach the AI provider.', undefined, {
    reason: err instanceof Error ? err.message.slice(0, 200) : String(err),
  });
}

/** Sends one prompt and returns the reply text. Errors come back as AI_FAILED with a readable message. */
export async function complete(http: Http, creds: AiCredentials, req: CompletionRequest): Promise<string> {
  try {
    const text = (await call(http, creds, req)).trim();
    if (!text) throw new AppError('AI_FAILED', 'The AI returned an empty answer.');
    return text;
  } catch (err) {
    throw aiError(err, creds);
  }
}
