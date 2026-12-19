import type { WorkMode } from '@jobbuddy/shared';
import { normalize } from '@core/modules/jobs/text';

/* ---------------- work mode ---------------- */

const NEGATED_REMOTE =
  /\b(no|not|non)[ -]remote\b|\bremote (work )?(is )?not (possible|available|an option|permitted)\b|\bwork from home is not (permitted|allowed|possible)\b|\b(100%|fully|full[- ]time) (on[- ]?site|in[- ]office)\b/;
const HYBRID = /\bhybrid\b|\b\d (days?|x) (a|per) week (in|at) (the )?office\b|\bpartially remote\b/;
const REMOTE =
  /\b(fully |100% )?remote\b|\bwork from (home|anywhere)\b|\bwfh\b|\bdistributed team\b|\btelecommute\b|\banywhere in (the )?world\b/;
const ONSITE = /\bon[- ]?site\b|\bin[- ]office\b|\boffice[- ]based\b|\bwork from office\b|\bwfo\b/;
/** "remote" used about servers, sensors or teams elsewhere, not about where you work */
const REMOTE_FALSE_FRIENDS =
  /\bremote (servers?|systems?|sensing|monitoring|desktop|access|devices?|patient|teams? in)\b/g;

/**
 * remote | hybrid | office from the explicit field first, then title/location, then the first part of the description.
 * Returns null when nothing says it; missing data is never treated as a mismatch.
 */
export function inferWorkMode(input: {
  declared?: string | null;
  title?: string | null;
  location?: string | null;
  description?: string | null;
}): WorkMode | null {
  const declared = normalize(input.declared);
  if (/remote|telecommute/.test(declared)) return 'remote';
  if (/hybrid/.test(declared)) return 'hybrid';
  if (/on[- ]?site|office|in[- ]person/.test(declared)) return 'office';

  const head = normalize(`${input.title ?? ''} | ${input.location ?? ''}`);
  const body = normalize(input.description).slice(0, 1500).replace(REMOTE_FALSE_FRIENDS, ' ');
  if (NEGATED_REMOTE.test(head) || NEGATED_REMOTE.test(body))
    return HYBRID.test(head) || HYBRID.test(body) ? 'hybrid' : 'office';
  if (HYBRID.test(head)) return 'hybrid';
  if (REMOTE.test(head)) return 'remote';
  if (HYBRID.test(body)) return 'hybrid';
  if (REMOTE.test(body)) return 'remote';
  if (ONSITE.test(head) || ONSITE.test(body)) return 'office';
  return null;
}

/* ---------------- salary ---------------- */

export type Salary = { min: number | null; max: number | null; currency: string | null; period: 'month' | 'year' };

/** How many times a period fits in a year (pay given per hour/day/week is annualised). */
const PERIODS_PER_YEAR: Record<string, number> = {
  hour: 2080,
  day: 260,
  week: 52,
  biweek: 26,
  month: 12,
  year: 1,
};

/** Builds a salary from numeric fields, normalising "per hour/day/week" to yearly. Drops 0/0 and swaps reversed ranges. */
export function salaryFrom(
  min: number | null | undefined,
  max: number | null | undefined,
  currency: string | null | undefined,
  period: string | null | undefined = 'year',
): Salary | null {
  let lo = Number.isFinite(min) && min! > 0 ? min! : null;
  let hi = Number.isFinite(max) && max! > 0 ? max! : null;
  if (lo == null && hi == null) return null;
  if (lo != null && hi != null && lo > hi) [lo, hi] = [hi, lo];
  const p = normalizePeriod(period);
  // a yearly equivalent under 1,000 or above 500 million in any currency is a parsing slip, not a salary
  const yearly = (v: number | null) => (v == null ? null : v * (PERIODS_PER_YEAR[p] ?? 1));
  const plausible = (v: number | null) => v == null || (v >= 1_000 && v <= 500_000_000);
  if (!plausible(yearly(lo))) lo = null;
  if (!plausible(yearly(hi))) hi = null;
  if (lo != null && hi != null && hi > lo * 8) hi = null; // "50k to 5 million" is two different numbers
  if (lo == null && hi == null) return null;
  if (p === 'month' || p === 'year')
    return { min: round(lo), max: round(hi), currency: currency?.toUpperCase() ?? null, period: p };
  const factor = PERIODS_PER_YEAR[p] ?? 1;
  return {
    min: lo == null ? null : round(lo * factor),
    max: hi == null ? null : round(hi * factor),
    currency: currency?.toUpperCase() ?? null,
    period: 'year',
  };
}

const round = (n: number | null) => (n == null ? null : Math.round(n));

function normalizePeriod(p: string | null | undefined): keyof typeof PERIODS_PER_YEAR {
  const s = normalize(p);
  if (/hour|^h$|hr/.test(s)) return 'hour';
  if (/day|^d$|daily/.test(s)) return 'day';
  if (/2 ?week|bi-?week|fortnight/.test(s)) return 'biweek';
  if (/week|^w$/.test(s)) return 'week';
  if (/month|^m$|pm|mo/.test(s)) return 'month';
  return 'year';
}

const CURRENCY_SYMBOLS: [RegExp, string][] = [
  [/₹|\binr\b|\brs\.?(?=\s?\d)|\brupees?\b/, 'INR'],
  [/\$|\busd\b/, 'USD'],
  [/€|\beur\b/, 'EUR'],
  [/£|\bgbp\b/, 'GBP'],
  [/\bcad\b/, 'CAD'],
  [/\baud\b/, 'AUD'],
  [/\bsgd\b/, 'SGD'],
  [/\baed\b/, 'AED'],
];

const NUM = String.raw`(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d+)?)`;
const UNIT = String.raw`\s*(k|lpa|lakhs?|lacs?|l|crores?|cr|million|mn|m)?\b`;
const RANGE = new RegExp(`${NUM}${UNIT}\\s*(?:-|to|–)\\s*(?:[₹$€£]|rs\\.?|inr|usd)?\\s*${NUM}${UNIT}`, 'i');
const SINGLE = new RegExp(
  `(?:up to|upto|max(?:imum)?|from|starting at)?\\s*(?:[₹$€£]|rs\\.?|inr|usd)\\s*${NUM}${UNIT}`,
  'i',
);
const LPA_SINGLE = new RegExp(`${NUM}\\s*(lpa|lakhs?|lacs?|crores?|cr)\\b`, 'i');

function scale(raw: string, unit: string | undefined): number {
  const n = Number(raw.replace(/,/g, ''));
  switch ((unit ?? '').toLowerCase()) {
    case 'k':
      return n * 1_000;
    case 'l':
    case 'lpa':
    case 'lakh':
    case 'lakhs':
    case 'lac':
    case 'lacs':
      return n * 100_000;
    case 'cr':
    case 'crore':
    case 'crores':
      return n * 10_000_000;
    case 'm':
    case 'mn':
    case 'million':
      return n * 1_000_000;
    default:
      return n;
  }
}

const PAY_WORDS =
  /salary|compensation|\bctc\b|\bpay\b|\bpays\b|package|remuneration|stipend|\blpa\b|per annum|p\.a\.|\bbase\b|\bote\b|wage|annual|hourly|monthly|per (year|month|hour|annum)|\/\s?(yr|year|hr|hour|mo|month)\b/;

/**
 * Finds a pay range in free text: "₹12–18 LPA", "12 to 18 lakhs per annum", "$120k - $150k", "€55,000/year", "Rs. 50,000 per month".
 * Only looks near pay words so "5+ years" or "200 employees" aren't read as salary.
 */
export function parseSalaryText(text: string | null | undefined): Salary | null {
  if (!text) return null;
  const s = normalize(text);
  const windows: string[] = [];
  const re =
    /(salary|compensation|ctc|pay|package|remuneration|stipend|lpa|per annum|p\.a\.|base|ote|₹|\$|€|£|\binr\b|\busd\b)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) && windows.length < 6) windows.push(s.slice(Math.max(0, m.index - 40), m.index + 90));
  for (const w of windows) {
    if (!PAY_WORDS.test(w)) continue; // a bare "₹5 lakh" may be a loan size or funding, not pay
    const range = RANGE.exec(w);
    const single = range ? null : (SINGLE.exec(w) ?? LPA_SINGLE.exec(w));
    if (!range && !single) continue;
    let lo: number, hi: number | null;
    if (range) {
      const unitHi = range[4] ?? range[2];
      // "12-18 LPA": the low end shares the unit; "50,000 to 5 lakh" does not
      const inherits = !range[2] && !range[1]!.includes(',') && Number(range[1]) < 1000;
      lo = scale(range[1]!, range[2] ?? (inherits ? unitHi : undefined));
      hi = scale(range[3]!, unitHi);
    } else {
      lo = scale(single![1]!, single![2]);
      hi = null;
    }
    if (lo < 100 && (hi == null || hi < 100)) continue; // "2-3" with no unit: years or headcount, not pay
    const currency =
      CURRENCY_SYMBOLS.find(([rx]) => rx.test(w))?.[1] ?? (/lpa|lakh|lac|crore|\bcr\b|ctc/.test(w) ? 'INR' : null);
    const period = /per (hour|hr)|\/\s?(hour|hr)|hourly/.test(w)
      ? 'hour'
      : /per month|\/\s?(month|mo)\b|monthly|p\.?m\.?\b/.test(w)
        ? 'month'
        : 'year';
    return salaryFrom(lo, hi, currency, period);
  }
  return null;
}
