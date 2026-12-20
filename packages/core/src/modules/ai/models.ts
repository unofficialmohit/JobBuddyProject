import type { AiProvider } from '@jobbuddy/shared';
import type { Http } from '@core/modules/jobs/http';
import { aiError } from '@core/modules/ai/client';

/*
 * Asks the provider which models this key can use, so the settings screen never offers a retired model.
 */

const MODEL_URLS: Record<Exclude<AiProvider, 'gemini' | 'claude'>, string> = {
  openai: 'https://api.openai.com/v1/models',
  groq: 'https://api.groq.com/openai/v1/models',
  openrouter: 'https://openrouter.ai/api/v1/models',
  mistral: 'https://api.mistral.ai/v1/models',
  deepseek: 'https://api.deepseek.com/models',
};

/** models that cannot write text: embeddings, speech, images, moderation */
const NOT_TEXT = /embed|whisper|tts|audio|speech|transcri|dall-e|image|imagen|veo|moderation|realtime|guard|aqa|ocr/i;

type ListResponse = { data?: { id: string; created?: number }[] };
type GeminiList = {
  models?: { name: string; supportedGenerationMethods?: string[] }[];
  nextPageToken?: string;
};

/** Flash first (fast, on the free tier), then lite, then pro; codenames and previews last; newer first. */
const version = (id: string) => Number(/(\d+(?:\.\d+)?)/.exec(id)?.[1] ?? 0);
const unstable = (id: string) => (/preview|exp|latest/i.test(id) ? 1 : 0);
const tier = (id: string) => (/flash-lite/.test(id) ? 1 : /flash/.test(id) ? 0 : /pro/.test(id) ? 2 : 3);

export async function listModels(http: Http, provider: AiProvider, apiKey: string): Promise<string[]> {
  const models = await fetchModels(http, provider, apiKey);
  console.log(`[ai] ${provider} model list → ${models.length} models: ${models.join(', ')}`);
  return models;
}

async function fetchModels(http: Http, provider: AiProvider, apiKey: string): Promise<string[]> {
  const init = { timeoutMs: 15_000 };
  try {
    if (provider === 'gemini') {
      const ids: string[] = [];
      let page = '';
      for (let i = 0; i < 5; i++) {
        const res = await http.json<GeminiList>(
          `https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000${page ? `&pageToken=${page}` : ''}`,
          { ...init, headers: { 'x-goog-api-key': apiKey } },
        );
        for (const m of res.models ?? [])
          if (m.supportedGenerationMethods?.includes('generateContent')) ids.push(m.name.replace(/^models\//, ''));
        if (!res.nextPageToken) break;
        page = encodeURIComponent(res.nextPageToken);
      }
      return ids
        .filter(id => !NOT_TEXT.test(id) && id.startsWith('gemini'))
        .sort(
          (a, b) => tier(a) - tier(b) || unstable(a) - unstable(b) || version(b) - version(a) || a.localeCompare(b),
        );
    }

    if (provider === 'claude') {
      // returned newest first
      const res = await http.json<ListResponse>('https://api.anthropic.com/v1/models?limit=1000', {
        ...init,
        headers: { 'x-api-key': apiKey, 'anthropic-version': '2026-10-21' },
      });
      return (res.data ?? []).map(m => m.id);
    }

    const res = await http.json<ListResponse>(MODEL_URLS[provider], {
      ...init,
      headers: { authorization: `Bearer ${apiKey}` },
    });
    return (res.data ?? [])
      .filter(m => !NOT_TEXT.test(m.id))
      .sort((a, b) => (b.created ?? 0) - (a.created ?? 0) || a.id.localeCompare(b.id))
      .map(m => m.id);
  } catch (err) {
    const failed = aiError(err, { provider, model: '', apiKey });
    console.warn(`[ai] ${provider} model list → failed: ${failed.message}`);
    throw failed;
  }
}
