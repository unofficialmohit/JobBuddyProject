/**
 * Text helpers shared by job sources, dedupe and matching.
 * Accents are folded with an explicit table instead of NFKD: dedupe keys saved in the database were made with it,
 * so it has to keep giving the same result (it also maps ß, æ, ø and ł, which NFKD leaves alone).
 */

const ACCENTS: Record<string, string> = {
  a: 'àáâãäåāăą',
  c: 'çćĉċč',
  d: 'ďđ',
  e: 'èéêëēĕėęě',
  g: 'ĝğġģ',
  h: 'ĥħ',
  i: 'ìíîïĩīĭįı',
  j: 'ĵ',
  k: 'ķ',
  l: 'ĺļľŀł',
  n: 'ñńņňŉ',
  o: 'òóôõöøōŏő',
  r: 'ŕŗř',
  s: 'śŝşšș',
  t: 'ţťŧț',
  u: 'ùúûüũūŭůűų',
  w: 'ŵ',
  y: 'ýÿŷ',
  z: 'źżž',
};
const FOLD = new Map<string, string>();
for (const [plain, variants] of Object.entries(ACCENTS)) {
  for (const ch of variants) {
    FOLD.set(ch, plain);
    FOLD.set(ch.toUpperCase(), plain.toUpperCase());
  }
}
FOLD.set('ß', 'ss');
FOLD.set('æ', 'ae');
FOLD.set('œ', 'oe');

export const foldAccents = (s: string): string => s.replace(/[\u0080-\uffff]/g, ch => FOLD.get(ch) ?? ch);

/** Lowercase, accent-free, single-spaced. Use for comparisons, never for display. */
export const normalize = (s: string | null | undefined): string =>
  foldAccents(s ?? '')
    .toLowerCase()
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();

/** Like normalize, but keeps only letters, digits and single spaces (for keys and hashes). */
export const simplify = (s: string | null | undefined): string =>
  normalize(s)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Company key: "Acme Technologies Pvt. Ltd." and "ACME" both become "acme". */
export function companyKey(name: string): string {
  const key = simplify(name)
    .replace(
      /\b(private|pvt|limited|ltd|llc|llp|inc|incorporated|corp|corporation|co|company|gmbh|ag|sa|bv|plc|technologies|technology|tech|software|solutions|labs|india|global)\b/g,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim();
  return key || simplify(name);
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  bull: '•',
  middot: '·',
};

export const decodeEntities = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });

/** Repairs UTF-8 that was decoded as Latin-1 somewhere upstream ("worldâ\u0080\u0099s" → "world’s"). */
function fixMojibake(s: string): string {
  if (!/[ÃÂâ][\u0080-\u00bf]/.test(s) || /[\u0100-\uffff]/.test(s)) return s;
  const fixed = Buffer.from(s, 'latin1').toString('utf8');
  return fixed.includes('\ufffd') ? s : fixed;
}

/**
 * Runs `clean` on the text up to the last `end`. Nothing after it closes any more, and looking for the end from every
 * "<" there would block the server for minutes on a broken page or mail.
 */
function upToLast(s: string, end: string, clean: (part: string) => string): string {
  const last = s.lastIndexOf(end);
  if (last < 0) return s;
  const cut = last + end.length;
  return clean(s.slice(0, cut)) + s.slice(cut);
}

/**
 * HTML → readable plain text: drops script/style, turns block tags and <br> into line breaks,
 * keeps list items as "• item". Also handles HTML that arrives entity-escaped (&lt;p&gt;…).
 */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return '';
  let s = fixMojibake(html);
  if (!/<[a-z!/]/i.test(s) && /&lt;\/?[a-z]/i.test(s)) s = decodeEntities(s);
  s = s.replace(/<(script|style|noscript|svg|head)\b[\s\S]*?<\/\1>/gi, ' ');
  s = upToLast(s, '-->', part => part.replace(/<!--[\s\S]*?-->/g, ' '));
  s = upToLast(s, '>', part =>
    part
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<li\b[^>]*>/gi, '\n• ')
      .replace(/<\/?(p|div|section|article|ul|ol|h[1-6]|tr|table|blockquote|header|footer)\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  );
  return decodeEntities(s)
    .replace(/[ \t\f\v\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Shortens long text for storage. Descriptions over this are rare and the tail is usually boilerplate. */
export const clip = (s: string, max = 20_000): string => (s.length > max ? `${s.slice(0, max)}…` : s);

/** Canonical URL for identity: https, lowercase host, no tracking params, no fragment, no trailing slash. */
export function canonicalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol) || !u.hostname || u.username || u.password) return null;
  const params = [...u.searchParams.entries()]
    .filter(([k]) => !/^(utm_|trk$|trackingid$|refid$|ref$|source$|gh_src$|lever-source)/i.test(k))
    .sort(([a], [b]) => a.localeCompare(b));
  const query = params.length ? `?${new URLSearchParams(params).toString()}` : '';
  const port = u.port && u.port !== '80' && u.port !== '443' ? `:${u.port}` : '';
  const path = u.pathname.replace(/\/+$/, '');
  return `https://${u.hostname.toLowerCase()}${port}${path}${query}`;
}

/** Parses ISO / RFC-822 / epoch-seconds dates. Naive ISO strings are treated as UTC. */
export function parseDate(v: unknown): Date | null {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return new Date(v < 1e12 ? v * 1000 : v);
  if (typeof v !== 'string') return null;
  const s = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(v.trim()) ? `${v.trim()}Z` : v.trim();
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}
