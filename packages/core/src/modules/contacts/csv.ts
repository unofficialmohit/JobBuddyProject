import { contactInputSchema, type ContactInput } from '@jobbuddy/shared';

/** RFC 4180 CSV: quoted fields, doubled quotes, commas and newlines inside quotes, CRLF or LF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter(r => r.some(c => c.trim() !== ''));
}

const COLUMNS: Record<keyof ContactInput, RegExp> = {
  email: /^(e-?mail|email address)$/,
  name: /^(name|full ?name|contact|contact name)$/,
  role: /^(role|title|job ?title|position|designation)$/,
  company: /^(company|company ?name|organi[sz]ation|employer)$/,
  domain: /^(domain|website|company ?website|url)$/,
};

const MAX_ROWS = 5000;

/** CSV text → valid contacts plus per-line errors (line numbers count the header as line 1). */
export function contactsFromCsv(text: string): {
  rows: { line: number; contact: ContactInput }[];
  errors: { line: number; message: string }[];
} {
  const [header, ...body] = parseCsv(text);
  const errors: { line: number; message: string }[] = [];
  if (!header) return { rows: [], errors: [{ line: 1, message: 'The file is empty' }] };
  const index = new Map<keyof ContactInput, number>();
  header.forEach((h, i) => {
    const name = h.trim().toLowerCase();
    for (const [key, re] of Object.entries(COLUMNS) as [keyof ContactInput, RegExp][])
      if (re.test(name) && !index.has(key)) index.set(key, i);
  });
  if (!index.has('email') || !index.has('company'))
    return { rows: [], errors: [{ line: 1, message: 'The header needs "email" and "company" columns' }] };
  if (body.length > MAX_ROWS) return { rows: [], errors: [{ line: 1, message: `At most ${MAX_ROWS} rows per file` }] };

  const rows: { line: number; contact: ContactInput }[] = [];
  body.forEach((cells, i) => {
    const line = i + 2;
    const pick = (k: keyof ContactInput) => {
      const v = cells[index.get(k) ?? -1]?.trim();
      return v ? v : undefined;
    };
    const domain = pick('domain')
      ?.replace(/^https?:\/\//i, '')
      .replace(/^www\./i, '')
      .replace(/\/.*$/, '');
    const parsed = contactInputSchema.safeParse({
      email: pick('email'),
      name: pick('name'),
      role: pick('role'),
      company: pick('company'),
      domain,
    });
    if (parsed.success) rows.push({ line, contact: parsed.data });
    else errors.push({ line, message: parsed.error.issues[0]?.message ?? 'Invalid row' });
  });
  return { rows, errors };
}
