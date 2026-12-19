import { inferWorkMode, parseSalaryText, type Salary } from '@core/modules/jobs/infer';
import { canonicalUrl, clip, decodeEntities, parseDate } from '@core/modules/jobs/text';
import type { AtsType, NormalizedJob } from '@core/modules/jobs/types';

export type RawJob = {
  source: NormalizedJob['source'];
  externalId: string | number | null | undefined;
  company: string | null | undefined;
  title: string | null | undefined;
  location?: string | null;
  /** the source's own work-mode field, if any ("remote", "onsite", "Fully Remote") */
  declaredMode?: string | null;
  /** plain text */
  description?: string | null;
  url: string | null | undefined;
  postedAt?: unknown;
  /** numeric salary from the source; when absent the description is searched */
  salary?: Salary | null;
  ats?: { type: AtsType; slug: string };
  companyDomain?: string | null;
};

const clean = (s: string | null | undefined) =>
  decodeEntities(s ?? '')
    .replace(/\s+/g, ' ')
    .trim();

/** Turns a source record into a NormalizedJob, or null when it lacks a title, company or usable https URL. */
export function makeJob(raw: RawJob): NormalizedJob | null {
  const title = clean(raw.title).slice(0, 300);
  const company = clean(raw.company).slice(0, 200);
  const url = canonicalUrl(raw.url);
  if (!title || !company || !url || !url.startsWith('https://')) return null;
  const location = clean(raw.location).slice(0, 300) || null;
  const description = clip((raw.description ?? '').trim());
  const salary = raw.salary ?? parseSalaryText(description);
  return {
    source: raw.source,
    externalId: String(raw.externalId ?? '').trim() || url,
    company,
    title,
    location,
    workMode: inferWorkMode({ declared: raw.declaredMode, title, location, description }),
    salaryMin: salary?.min ?? null,
    salaryMax: salary?.max ?? null,
    salaryCurrency: salary?.currency ?? null,
    salaryPeriod: salary ? salary.period : null,
    description,
    url,
    postedAt: parseDate(raw.postedAt),
    ...(raw.ats ? { ats: raw.ats } : {}),
    companyDomain: raw.companyDomain ?? null,
  };
}

export const compact = <T>(items: (T | null | undefined)[]): T[] => items.filter((x): x is T => x != null);

/** Child tags of an XML fragment as text. CDATA is unwrapped, entities decoded; nested elements are flattened to their text and also listed under their own names. */
function childTexts(body: string, into: Record<string, string>): void {
  for (const [, tag = '', value = ''] of body.matchAll(/<([a-z][\w:-]*)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const key = tag.toLowerCase();
    const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(value);
    if (cdata) {
      into[key] = cdata[1] ?? '';
    } else if (/<[a-z][\w:-]*\b[^>]*>/i.test(value)) {
      childTexts(value, into);
      into[key] = decodeEntities(value.replace(/<[^>]+>/g, ' '))
        .replace(/\s+/g, ' ')
        .trim();
    } else {
      into[key] = decodeEntities(value);
    }
  }
}

/** Minimal XML reader: each `<element>`'s child tags as text. `elements` is the record tag, <item> for RSS. */
function parseXmlItems(xml: string, elements: readonly string[] = ['item']): Record<string, string>[] {
  const items: Record<string, string>[] = [];
  const names = elements.join('|');
  for (const [, , body = ''] of xml.matchAll(new RegExp(`<(${names})(?![\\w:-])[^>]*>([\\s\\S]*?)<\\/\\1>`, 'gi'))) {
    const item: Record<string, string> = {};
    childTexts(body, item);
    items.push(item);
  }
  return items;
}

/** Minimal RSS reader: each <item>'s child tags as text (CDATA unwrapped, entities decoded). */
export const parseRssItems = (xml: string): Record<string, string>[] => parseXmlItems(xml, ['item']);

/** Workday-style relative dates: "Posted Today", "Posted Yesterday", "Posted 3 Days Ago". "30+ Days" → unknown. */
export function relativePosted(text: string | null | undefined, now = new Date()): Date | null {
  const s = (text ?? '').toLowerCase();
  if (/\+/.test(s)) return null;
  const day = 86_400_000;
  if (/today|just posted/.test(s)) return new Date(now.getTime());
  if (/yesterday/.test(s)) return new Date(now.getTime() - day);
  const n = /(\d+)\s*days?/.exec(s);
  return n ? new Date(now.getTime() - Number(n[1]) * day) : null;
}
