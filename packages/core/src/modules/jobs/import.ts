import type { ImportJobInput } from '@jobbuddy/shared';
import { AppError } from '@core/errors';
import { parseAtsUrl } from '@core/modules/jobs/ats-url';
import { canonicalJobHash } from '@core/modules/jobs/dedupe';
import type { Http } from '@core/modules/jobs/http';
import { salaryFrom } from '@core/modules/jobs/infer';
import { fetchPosting } from '@core/modules/jobs/sources/ats';
import { makeJob } from '@core/modules/jobs/sources/common';
import { htmlToText } from '@core/modules/jobs/text';
import type { Board, NormalizedJob } from '@core/modules/jobs/types';

/** "acme-labs" → "Acme Labs": a readable company name when the board API doesn't give one. */
export const nameFromSlug = (slug: string) =>
  slug
    .split('/')[0]!
    .split(/[-_]+/)
    .filter(Boolean)
    .map(w => w[0]!.toUpperCase() + w.slice(1))
    .join(' ');

type JsonLd = Record<string, unknown>;
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : null);
const obj = (v: unknown): JsonLd => (v && typeof v === 'object' ? (v as JsonLd) : {});

/** Finds a schema.org JobPosting in the page's JSON-LD blocks (top level, arrays or @graph). */
export function findJobPosting(html: string): JsonLd | null {
  for (const [, body = ''] of html.matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    let data: unknown;
    try {
      data = JSON.parse(body.trim());
    } catch {
      continue;
    }
    const queue = asArray(data);
    while (queue.length) {
      const node = obj(queue.shift());
      const type = asArray(node['@type']).map(String);
      if (type.includes('JobPosting')) return node;
      queue.push(...asArray(node['@graph']));
    }
  }
  return null;
}

function fromJsonLd(p: JsonLd, url: string): NormalizedJob | null {
  const org = obj(p.hiringOrganization);
  const places = asArray(p.jobLocation).map(l => {
    const a = obj(obj(l).address);
    const country = typeof a.addressCountry === 'object' ? str(obj(a.addressCountry).name) : str(a.addressCountry);
    return [str(a.addressLocality), str(a.addressRegion), country].filter(Boolean).join(', ');
  });
  const remote = asArray(p.jobLocationType).some(t => String(t).toUpperCase() === 'TELECOMMUTE');
  const pay = obj(p.baseSalary);
  const value = obj(pay.value);
  const amount = (k: string) => (typeof value[k] === 'number' ? value[k] : Number(str(value[k]) ?? NaN));
  const salary = salaryFrom(
    Number.isFinite(amount('minValue')) ? amount('minValue') : amount('value'),
    Number.isFinite(amount('maxValue')) ? amount('maxValue') : null,
    str(pay.currency),
    str(value.unitText),
  );
  const ident = obj(p.identifier);
  return makeJob({
    source: 'manual',
    externalId: url,
    company: str(org.name) ?? str(ident.name),
    title: str(p.title),
    location: places.filter(Boolean).join('; ') || (remote ? 'Remote' : null),
    declaredMode: remote ? 'remote' : null,
    description: htmlToText(str(p.description)),
    url,
    postedAt: str(p.datePosted),
    salary,
  });
}

const pageTitle = (html: string) =>
  htmlToText(
    /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i.exec(html)?.[1] ??
      /<title>([\s\S]*?)<\/title>/i.exec(html)?.[1] ??
      '',
  );

/**
 * Paste a link or text → one NormalizedJob. Known boards keep their source (so a later scan links to the same row);
 * anything else is source "manual".
 * Order: ATS API for known boards → JSON-LD JobPosting on the page → the pasted text with the given title/company.
 */
export async function importJob(http: Http, input: ImportJobInput): Promise<NormalizedJob> {
  let pageText = '';
  let guessTitle: string | null = null;
  if (input.url) {
    const link = parseAtsUrl(input.url);
    if (link?.jobId) {
      const board: Board = {
        type: link.type,
        slug: link.slug,
        company: input.company ?? nameFromSlug(link.slug),
        domain: null,
      };
      const job = await fetchPosting(http, board, link.jobId).catch(() => null);
      if (job) return job;
    }
    const html = await http.text(input.url).catch(() => '');
    const posting = html ? findJobPosting(html) : null;
    const job = posting ? fromJsonLd(posting, input.url) : null;
    if (job) return { ...job, ...(link ? { ats: { type: link.type, slug: link.slug } } : {}) };
    pageText = htmlToText(html);
    guessTitle = html ? pageTitle(html) : null;
  }

  const text = input.text ?? pageText;
  const title = input.title ?? (input.text ? input.text.split('\n')[0] : guessTitle);
  const company =
    input.company ?? (input.url ? new URL(input.url).hostname.replace(/^(www|careers|jobs)\./, '') : null);
  const job =
    text.length >= 40 && title && company
      ? makeJob({
          source: 'manual',
          externalId: input.url ?? `text:${canonicalJobHash({ company, title, location: null })}`,
          company,
          title,
          description: text,
          url: input.url ?? 'https://jobbuddy.invalid/pasted',
        })
      : null;
  if (!job) {
    throw new AppError(
      'IMPORT_FAILED',
      input.url ? "Couldn't read a job from this page. Paste the job text instead." : 'Add the job title and company.',
    );
  }
  return job;
}
