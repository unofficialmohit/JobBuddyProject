import { PROVIDER_KEYS, type ProviderName } from '@shared/enums';

/** 'apiKey' → 'api_key', 'clientId' → 'client_id' */
const snake = (field: string) => field.replace(/[A-Z]/g, c => `_${c.toLowerCase()}`);

/** The JSON name of one key field: hunter + apiKey → 'hunter_api_key'. */
export const keyImportName = (provider: ProviderName, field: string) => `${provider}_${snake(field)}`;

/** Every key field of the given providers, as the names the import accepts. */
function nameMap(providers: readonly ProviderName[]): Map<string, { provider: ProviderName; field: string }> {
  const map = new Map<string, { provider: ProviderName; field: string }>();
  for (const provider of providers)
    for (const field of PROVIDER_KEYS[provider]) map.set(keyImportName(provider, field), { provider, field });
  return map;
}

/** A JSON template with every key field of these providers and an empty value, for the user to copy and fill in. */
export function keyImportTemplate(providers: readonly ProviderName[]): string {
  const body = [...nameMap(providers).keys()].map(name => `  "${name}": ""`).join(',\n');
  return `{\n${body}\n}`;
}

type Scan = { ok: true; pairs: [string, string][] } | { ok: false };

/**
 * A small tolerant reader for one flat object of string values: accepts unquoted keys, single or double quotes,
 * trailing commas, line and block comments, and bare numbers as values. Nothing is evaluated.
 */
function scanObject(text: string): Scan {
  let i = 0;
  const skip = () => {
    for (;;) {
      while (i < text.length && /\s/.test(text[i]!)) i++;
      if (text.startsWith('//', i)) while (i < text.length && text[i] !== '\n') i++;
      else if (text.startsWith('/*', i)) {
        const end = text.indexOf('*/', i + 2);
        i = end < 0 ? text.length : end + 2;
      } else return;
    }
  };
  const str = (): string | null => {
    const quote = text[i]!;
    let out = '';
    i++;
    while (i < text.length && text[i] !== quote) {
      if (text[i] === '\\' && i + 1 < text.length) {
        i++;
        const map: Record<string, string> = { n: '\n', t: '\t', r: '\r' };
        out += map[text[i]!] ?? text[i]!;
      } else out += text[i]!;
      i++;
    }
    if (i >= text.length) return null;
    i++;
    return out;
  };
  const word = () => {
    const start = i;
    while (i < text.length && /[\w$.+-]/.test(text[i]!)) i++;
    return text.slice(start, i);
  };

  skip();
  if (text[i] !== '{') return { ok: false };
  i++;
  const pairs: [string, string][] = [];
  for (;;) {
    skip();
    if (text[i] === '}') {
      i++;
      break;
    }
    const key = text[i] === '"' || text[i] === "'" ? str() : word();
    if (!key) return { ok: false };
    skip();
    if (text[i] !== ':') return { ok: false };
    i++;
    skip();
    const value = text[i] === '"' || text[i] === "'" ? str() : word();
    if (value === null) return { ok: false };
    pairs.push([key, value]);
    skip();
    if (text[i] === ',') i++;
    else if (text[i] !== '}') return { ok: false };
  }
  skip();
  return i === text.length ? { ok: true, pairs } : { ok: false };
}

export type KeyImportResult =
  | { ok: true; values: Partial<Record<ProviderName, Record<string, string>>>; count: number }
  | { ok: false; error: 'syntax' | 'unknown'; unknown: string[] };

/**
 * Reads the pasted JSON for the given providers. Empty values are ignored; names that are not key fields of these
 * providers are rejected (listed in `unknown`, names only: values are never returned in an error).
 */
export function parseKeyImport(text: string, providers: readonly ProviderName[]): KeyImportResult {
  const scanned = scanObject(text);
  if (!scanned.ok) return { ok: false, error: 'syntax', unknown: [] };
  const names = nameMap(providers);
  const unknown = scanned.pairs.map(([k]) => k).filter(k => !names.has(k.toLowerCase()));
  if (unknown.length)
    return { ok: false, error: 'unknown', unknown: [...new Set(unknown)].slice(0, 10).map(k => k.slice(0, 40)) };
  const values: Partial<Record<ProviderName, Record<string, string>>> = {};
  let count = 0;
  for (const [k, v] of scanned.pairs) {
    const value = v.trim();
    if (!value) continue;
    const { provider, field } = names.get(k.toLowerCase())!;
    (values[provider] ??= {})[field] = value;
    count++;
  }
  return { ok: true, values, count };
}
