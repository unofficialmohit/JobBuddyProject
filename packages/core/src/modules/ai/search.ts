import type { AiProvider } from '@jobbuddy/shared';
import { AppError } from '@core/errors';
import { aiError, type AiCredentials } from '@core/modules/ai/client';
import type { Http } from '@core/modules/jobs/http';

/*
 * One grounded web-search call, only for providers whose API runs the search itself (Claude, Gemini, OpenAI).
 * Everything returned is raw material: callers must check any fact against `text` / `evidence` in code.
 */

const SEARCH_TIMEOUT_MS = 60_000;
const MAX_PAUSE_RESUMES = 2;

const SEARCH_PROVIDERS: readonly AiProvider[] = ['claude', 'gemini', 'openai'];
export const supportsWebSearch = (provider: AiProvider) => SEARCH_PROVIDERS.includes(provider);

export type SearchAnswer = {
  /** the model's answer text */
  text: string;
  /** text that came from the search itself: cited passages and result titles */
  evidence: string;
  /** source pages, in the order the API returned them */
  urls: string[];
};

type ClaudeBlock = {
  type: string;
  text?: string;
  citations?: { url?: string; title?: string; cited_text?: string }[];
  content?: unknown;
};
type ClaudeResponse = { content?: ClaudeBlock[]; stop_reason?: string };

type GeminiResponse = {
  candidates?: {
    content?: { parts?: { text?: string }[] };
    finishReason?: string;
    groundingMetadata?: { groundingChunks?: { web?: { uri?: string; title?: string } }[] };
  }[];
  promptFeedback?: { blockReason?: string };
};

type OpenAiResponse = {
  status?: string;
  output?: {
    type: string;
    content?: {
      type: string;
      text?: string;
      refusal?: string;
      annotations?: { type?: string; url?: string; title?: string }[];
    }[];
  }[];
};

const declined = () => new AppError('AI_FAILED', 'The AI declined to search.');

async function claudeSearch(http: Http, creds: AiCredentials, system: string, prompt: string): Promise<SearchAnswer> {
  const headers = { 'x-api-key': creds.apiKey, 'anthropic-version': '2026-10-21' };
  const messages: { role: string; content: unknown }[] = [{ role: 'user', content: prompt }];
  const blocks: ClaudeBlock[] = [];
  for (let turn = 0; turn <= MAX_PAUSE_RESUMES; turn++) {
    const res = await http.postJson<ClaudeResponse>(
      'https://api.anthropic.com/v1/messages',
      {
        model: creds.model,
        max_tokens: 2000,
        system,
        messages,
        output_config: { effort: 'low' },
        tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 3 }],
      },
      { timeoutMs: SEARCH_TIMEOUT_MS, headers },
    );
    if (res.stop_reason === 'refusal') throw declined();
    blocks.push(...(res.content ?? []));
    // pause_turn: the search ran long; hand the partial answer back once or twice, then use what we have
    if (res.stop_reason !== 'pause_turn') break;
    messages.push({ role: 'assistant', content: res.content ?? [] });
  }
  const text: string[] = [];
  const evidence: string[] = [];
  const urls: string[] = [];
  for (const b of blocks) {
    if (b.type === 'text') {
      text.push(b.text ?? '');
      for (const c of b.citations ?? []) {
        if (c.url) urls.push(c.url);
        evidence.push(c.cited_text ?? '', c.title ?? '', c.url ?? '');
      }
    } else if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) {
      for (const r of b.content as { url?: string; title?: string; page_content?: string }[]) {
        if (r.url) urls.push(r.url);
        evidence.push(r.title ?? '', r.url ?? '', typeof r.page_content === 'string' ? r.page_content : '');
      }
    }
  }
  return { text: text.join(''), evidence: evidence.join('\n'), urls: [...new Set(urls)] };
}

async function geminiSearch(http: Http, creds: AiCredentials, system: string, prompt: string): Promise<SearchAnswer> {
  const res = await http.postJson<GeminiResponse>(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(creds.model)}:generateContent`,
    {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      tools: [{ google_search: {} }],
      generationConfig: { maxOutputTokens: 1500 },
    },
    { timeoutMs: SEARCH_TIMEOUT_MS, headers: { 'x-goog-api-key': creds.apiKey } },
  );
  const cand = res.candidates?.[0];
  if (res.promptFeedback?.blockReason || cand?.finishReason === 'SAFETY') throw declined();
  const chunks = cand?.groundingMetadata?.groundingChunks ?? [];
  return {
    text: (cand?.content?.parts ?? []).map(p => p.text ?? '').join(''),
    evidence: chunks.map(c => `${c.web?.title ?? ''}\n${c.web?.uri ?? ''}`).join('\n'),
    urls: [...new Set(chunks.flatMap(c => (c.web?.uri ? [c.web.uri] : [])))],
  };
}

async function openAiSearch(http: Http, creds: AiCredentials, system: string, prompt: string): Promise<SearchAnswer> {
  const res = await http.postJson<OpenAiResponse>(
    'https://api.openai.com/v1/responses',
    {
      model: creds.model,
      instructions: system,
      input: prompt,
      tools: [{ type: 'web_search' }],
      max_output_tokens: 2000,
    },
    { timeoutMs: SEARCH_TIMEOUT_MS, headers: { authorization: `Bearer ${creds.apiKey}` } },
  );
  const text: string[] = [];
  const evidence: string[] = [];
  const urls: string[] = [];
  for (const item of res.output ?? []) {
    for (const part of item.content ?? []) {
      if (part.type === 'refusal') throw declined();
      if (part.type !== 'output_text') continue;
      text.push(part.text ?? '');
      for (const a of part.annotations ?? []) {
        if (a.url) urls.push(a.url);
        evidence.push(a.title ?? '', a.url ?? '');
      }
    }
  }
  return { text: text.join(''), evidence: evidence.join('\n'), urls: [...new Set(urls)] };
}

/** Runs one web-searching completion. Throws AI_FAILED for any failure (bad key, quota, refusal, provider without search). */
export async function webSearch(
  http: Http,
  creds: AiCredentials,
  req: { system: string; prompt: string },
): Promise<SearchAnswer> {
  try {
    if (creds.provider === 'claude') return await claudeSearch(http, creds, req.system, req.prompt);
    if (creds.provider === 'gemini') return await geminiSearch(http, creds, req.system, req.prompt);
    if (creds.provider === 'openai') return await openAiSearch(http, creds, req.system, req.prompt);
    throw new AppError('VALIDATION', `${creds.provider} has no web search in its API.`);
  } catch (err) {
    throw aiError(err, creds);
  }
}
