import { describe, expect, it } from 'vitest';
import { AppError } from '@core/errors';
import { aiError, complete, type AiCredentials } from '@core/modules/ai/client';
import { completeJson } from '@core/modules/ai/json';
import { createHttp, HttpError, type FetchLike } from '@core/modules/jobs/http';
import { supportsWebSearch, webSearch } from '@core/modules/ai/search';

type Call = { url: string; headers: Record<string, string>; body: Record<string, unknown> };

function stub(reply: object | ((n: number) => Response), calls: Call[] = []) {
  let n = 0;
  const fetch: FetchLike = (url, init) => {
    calls.push({
      url,
      headers: init?.headers as Record<string, string>,
      body: JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as Record<string, unknown>,
    });
    n++;
    return Promise.resolve(
      typeof reply === 'function'
        ? (reply as (n: number) => Response)(n)
        : new Response(JSON.stringify(reply), { status: 200 }),
    );
  };
  return { http: createHttp({ fetch, retries: 0 }), calls };
}

const creds = (provider: AiCredentials['provider'], model = 'm-1'): AiCredentials => ({
  provider,
  model,
  apiKey: 'k-123',
});
const ask = { system: 'sys', prompt: 'hello' };

describe('complete: request building per provider', () => {
  it('claude: key header, effort, token floor and the server-side fallback for known models', async () => {
    const { http, calls } = stub({ content: [{ type: 'text', text: ' hi ' }], stop_reason: 'end_turn' });
    expect(await complete(http, creds('claude', 'claude-opus-5-5'), { ...ask, maxTokens: 50 })).toBe('hi');
    const c = calls[0]!;
    expect(c.url).toBe('https://api.anthropic.com/v1/messages');
    expect(c.headers['x-api-key']).toBe('k-123');
    expect(c.headers['anthropic-beta']).toBeDefined();
    expect(c.body.max_tokens).toBe(2000);
    expect(c.body.fallbacks).toBe('default');
    expect(c.body.system).toBe('sys');
    expect(c.body.messages).toEqual([{ role: 'user', content: 'hello' }]);
  });

  it('claude: no fallback for other models; joins text blocks and skips the rest', async () => {
    const { http, calls } = stub({
      content: [
        { type: 'thinking', text: 'ignore' },
        { type: 'text', text: 'a' },
        { type: 'text', text: 'b' },
      ],
    });
    expect(await complete(http, creds('claude', 'claude-haiku-5-5'), ask)).toBe('ab');
    expect(calls[0]!.body.fallbacks).toBeUndefined();
    expect(calls[0]!.headers['anthropic-beta']).toBeUndefined();
  });

  it('claude: a refusal is an AI_FAILED', async () => {
    const { http } = stub({ content: [], stop_reason: 'refusal' });
    await expect(complete(http, creds('claude'), ask)).rejects.toMatchObject({ code: 'AI_FAILED' });
  });

  it('gemini: model in the url, key header, blocked prompts fail', async () => {
    const { http, calls } = stub({ candidates: [{ content: { parts: [{ text: 'x' }, { text: 'y' }] } }] });
    expect(await complete(http, creds('gemini', 'gemini 2/flash'), ask)).toBe('xy');
    expect(calls[0]!.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini%202%2Fflash:generateContent',
    );
    expect(calls[0]!.headers['x-goog-api-key']).toBe('k-123');
    const blocked = stub({ promptFeedback: { blockReason: 'SAFETY' } });
    await expect(complete(blocked.http, creds('gemini'), ask)).rejects.toMatchObject({ code: 'AI_FAILED' });
  });

  it('openai uses max_completion_tokens, the other chat providers use max_tokens', async () => {
    const body = { choices: [{ message: { content: 'ok' } }] };
    const a = stub(body);
    await complete(a.http, creds('openai'), { ...ask, maxTokens: 10 });
    expect(a.calls[0]!.url).toBe('https://api.openai.com/v1/chat/completions');
    expect(a.calls[0]!.body.max_completion_tokens).toBe(40);
    expect(a.calls[0]!.body.max_tokens).toBeUndefined();
    expect(a.calls[0]!.headers.authorization).toBe('Bearer k-123');

    for (const [provider, host] of [
      ['groq', 'api.groq.com'],
      ['openrouter', 'openrouter.ai'],
      ['mistral', 'api.mistral.ai'],
      ['deepseek', 'api.deepseek.com'],
    ] as const) {
      const s = stub(body);
      await complete(s.http, creds(provider), { ...ask, maxTokens: 10 });
      expect(s.calls[0]!.url).toContain(host);
      expect(s.calls[0]!.body.max_tokens).toBe(10);
      expect(s.calls[0]!.body.messages).toEqual([
        { role: 'system', content: 'sys' },
        { role: 'user', content: 'hello' },
      ]);
    }
  });

  it('an empty answer is an AI_FAILED, and an unknown provider is rejected', async () => {
    const empty = stub({ choices: [{ message: { content: '  ' } }] });
    await expect(complete(empty.http, creds('groq'), ask)).rejects.toThrow(/empty answer/);
    const none = stub({});
    await expect(complete(none.http, creds('nope' as AiCredentials['provider']), ask)).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });
});

describe('aiError', () => {
  const c = creds('openai', 'gpt-x');
  it('maps HTTP statuses to readable messages', () => {
    const msg = (status: number) => aiError(new HttpError('u', status, 'x'), c).message;
    expect(msg(401)).toMatch(/rejected the API key/);
    expect(msg(403)).toMatch(/rejected the API key/);
    expect(msg(404)).toContain('"gpt-x"');
    expect(msg(429)).toMatch(/rate limiting/);
    expect(msg(418)).toMatch(/HTTP 418/);
    expect(aiError(new HttpError('u', 401, 'x'), c).code).toBe('AI_FAILED');
  });

  it('keeps AppErrors and wraps network failures', () => {
    const own = new AppError('VALIDATION', 'mine');
    expect(aiError(own, c)).toBe(own);
    const net = aiError(new Error('ECONNRESET'), c);
    expect(net.code).toBe('AI_FAILED');
    expect(net.message).toMatch(/Could not reach/);
    expect(net.details).toEqual({ reason: 'ECONNRESET' });
  });

  it('turns a failing call into AI_FAILED through complete()', async () => {
    const s = stub(() => new Response('no', { status: 401 }));
    await expect(complete(s.http, c, ask)).rejects.toThrow(/rejected the API key/);
  });
});

describe('completeJson', () => {
  const json = (text: string) => stub({ choices: [{ message: { content: text } }] });
  it('finds the object inside a fence or a sentence', async () => {
    expect(await completeJson(json('```json\n{"a": 1}\n```').http, creds('groq'), ask)).toEqual({ a: 1 });
    expect(await completeJson(json('Sure! {"a": {"b": 2}} done').http, creds('groq'), ask)).toEqual({ a: { b: 2 } });
  });
  it('rejects answers without usable JSON', async () => {
    await expect(completeJson(json('no braces').http, creds('groq'), ask)).rejects.toThrow(/did not answer with JSON/);
    await expect(completeJson(json('{oops}').http, creds('groq'), ask)).rejects.toThrow(/not valid JSON/);
  });
});

describe('webSearch', () => {
  it('knows which providers can search', () => {
    expect(supportsWebSearch('claude')).toBe(true);
    expect(supportsWebSearch('gemini')).toBe(true);
    expect(supportsWebSearch('openai')).toBe(true);
    expect(supportsWebSearch('groq')).toBe(false);
  });

  it('rejects providers without search', async () => {
    await expect(webSearch(stub({}).http, creds('groq'), ask)).rejects.toThrow(/no web search/);
  });

  it('claude: collects text, citations and result urls; resumes a paused turn', async () => {
    const calls: Call[] = [];
    const { http } = stub(n => {
      const body =
        n === 1
          ? { stop_reason: 'pause_turn', content: [{ type: 'text', text: 'part ' }] }
          : {
              stop_reason: 'end_turn',
              content: [
                {
                  type: 'text',
                  text: 'two',
                  citations: [{ url: 'https://a.test', title: 'A', cited_text: 'quoted' }],
                },
                {
                  type: 'web_search_tool_result',
                  content: [{ url: 'https://a.test', title: 'A', page_content: 'page' }, { url: 'https://b.test' }],
                },
              ],
            };
      return new Response(JSON.stringify(body));
    }, calls);
    const out = await webSearch(http, creds('claude'), ask);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.body.messages as unknown[]).toHaveLength(2);
    expect(out.text).toBe('part two');
    expect(out.urls).toEqual(['https://a.test', 'https://b.test']);
    expect(out.evidence).toContain('quoted');
    expect(out.evidence).toContain('page');
  });

  it('claude: stops after the pause limit', async () => {
    const calls: Call[] = [];
    const { http } = stub(
      () => new Response(JSON.stringify({ stop_reason: 'pause_turn', content: [{ type: 'text', text: 'x' }] })),
      calls,
    );
    expect((await webSearch(http, creds('claude'), ask)).text).toBe('xxx');
    expect(calls).toHaveLength(3);
  });

  it('gemini and openai: parse grounding and annotations, and report refusals', async () => {
    const g = stub({
      candidates: [
        {
          content: { parts: [{ text: 'g' }] },
          groundingMetadata: { groundingChunks: [{ web: { uri: 'https://g.test', title: 'G' } }] },
        },
      ],
    });
    expect(await webSearch(g.http, creds('gemini'), ask)).toMatchObject({ text: 'g', urls: ['https://g.test'] });
    const blocked = stub({ candidates: [{ finishReason: 'SAFETY' }] });
    await expect(webSearch(blocked.http, creds('gemini'), ask)).rejects.toMatchObject({ code: 'AI_FAILED' });

    const o = stub({
      output: [
        {
          type: 'message',
          content: [{ type: 'output_text', text: 'o', annotations: [{ url: 'https://o.test', title: 'O' }] }],
        },
      ],
    });
    expect(await webSearch(o.http, creds('openai'), ask)).toMatchObject({ text: 'o', urls: ['https://o.test'] });
    const refused = stub({ output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'no' }] }] });
    await expect(webSearch(refused.http, creds('openai'), ask)).rejects.toMatchObject({ code: 'AI_FAILED' });
  });

  it('maps a failing search call to AI_FAILED', async () => {
    const s = stub(() => new Response('x', { status: 429 }));
    await expect(webSearch(s.http, creds('claude'), ask)).rejects.toThrow(/rate limiting/);
  });
});
