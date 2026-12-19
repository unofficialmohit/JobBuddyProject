import { simplify } from '@core/modules/jobs/text';

/** Rewrites common title shorthands so "Sr. SDE", "FE Dev" and "Senior Software Engineer" compare cleanly. */
const SYNONYMS: [RegExp, string][] = [
  [/\bsde\b|\bswe\b|\bsoftware development engineer\b/g, 'software engineer'],
  [/\bsdet\b/g, 'qa automation engineer'],
  [/\bfe\b/g, 'frontend'],
  [/\bbe\b/g, 'backend'],
  [/\bfront end\b|\bfront-end\b/g, 'frontend'],
  [/\bback end\b|\bback-end\b/g, 'backend'],
  [/\bfull stack\b|\bfull-stack\b/g, 'fullstack'],
  [/\bdev\b|\bdevs\b|\bprogrammer\b|\bcoder\b/g, 'developer'],
  [/\bengg\b|\beng\b/g, 'engineer'],
  [/\bml\b/g, 'machine learning'],
  [/\bai\b/g, 'artificial intelligence'],
  [/\bqa\b|\bquality assurance\b|\btester\b/g, 'qa'],
  [/\bui ux\b|\bux ui\b/g, 'ui ux'],
  [/\bsr\b/g, 'senior'],
  [/\bjr\b/g, 'junior'],
  [/\bmgr\b/g, 'manager'],
  [/\breact js\b|\breactjs\b/g, 'react'],
  [/\bnode js\b|\bnodejs\b/g, 'node'],
  [/\bmern\b|\bmean\b/g, 'fullstack'],
];

function normalizeTitle(title: string): string {
  let s = ` ${simplify(title)} `;
  for (const [re, to] of SYNONYMS) s = s.replace(re, to);
  return s.replace(/\s+/g, ' ').trim();
}

/** Role families: two titles in the same family are related even with different wording. */
const FAMILIES: [string, RegExp][] = [
  ['mobile', /\b(mobile|android|ios|react native|flutter|swift|kotlin)\b/],
  ['frontend', /\b(frontend|ui developer|ui engineer|web developer|react|angular|vue)\b/],
  [
    'backend',
    /\b(backend|api|node|django|java developer|python developer|golang|go developer|php|\.?net developer|server side)\b/,
  ],
  ['fullstack', /\bfullstack\b/],
  ['data', /\b(data (engineer|analyst|scientist|science|analytics)|analytics|bi developer|etl|big data)\b/],
  ['ml', /\b(machine learning|artificial intelligence|deep learning|nlp|computer vision|llm|genai|gen ai)\b/],
  ['devops', /\b(devops|sre|site reliability|platform engineer|cloud engineer|infrastructure|devsecops)\b/],
  ['qa', /\b(qa|test|automation engineer|sdet)\b/],
  ['design', /\b(designer|ui ux|ux|product design)\b/],
  ['product', /\b(product manager|product owner|program manager|project manager)\b/],
  ['security', /\b(security|appsec|penetration|cyber)\b/],
  ['embedded', /\b(embedded|firmware|iot)\b/],
  ['game', /\b(game|unity|unreal)\b/],
  ['software', /\b(software engineer|software developer|developer|engineer)\b/],
];

function roleFamilies(title: string): Set<string> {
  const t = normalizeTitle(title);
  const out = new Set<string>();
  for (const [family, re] of FAMILIES) if (re.test(t)) out.add(family);
  // full stack covers both halves
  if (out.has('fullstack')) {
    out.add('frontend');
    out.add('backend');
  }
  return out;
}

/** Titles that are never software roles, whatever words they share with one. */
const NON_TECH =
  /\b(civil|mechanical|electrical|chemical|structural|hvac|site|sales|marketing|accountant|account executive|business development|recruiter|talent acquisition|hr|receptionist|customer support|customer success|data entry|content writer|copywriter|teacher|nurse|driver|warehouse|telecaller|field)\b/;

export const isNonTechTitle = (title: string): boolean =>
  NON_TECH.test(normalizeTitle(title)) &&
  !/\b(software|developer|engineer(ing)? (manager|lead)|devops|data)\b/.test(normalizeTitle(title));

/**
 * Seniority level of a title: 0 intern · 1 junior · 2 mid (no marker) · 3 senior · 4 lead/staff/principal/architect · 5 manager+.
 */
export function titleLevel(title: string): number {
  const t = normalizeTitle(title);
  if (/\b(intern|internship|trainee|apprentice)\b/.test(t)) return 0;
  if (/\b(head of|director|vp|vice president|chief|cto)\b/.test(t)) return 5;
  if (/\b(engineering manager|manager)\b/.test(t) && !/\bproduct manager|project manager\b/.test(t)) return 5;
  if (/\b(lead|staff|principal|architect)\b/.test(t)) return 4;
  if (/\b(senior|iii|iv|level 3|l3|sde 3|sde iii)\b/.test(t)) return 3;
  if (/\b(junior|associate|entry level|graduate|fresher|i|level 1|sde 1)\b/.test(t)) return 1;
  return 2;
}

/** Expected title level for someone with this much experience. */
export function levelForExperience(months: number): number {
  if (months < 12) return 1;
  if (months < 48) return 2;
  if (months < 96) return 3;
  return 4;
}

const STOP = new Set([
  'senior',
  'junior',
  'lead',
  'staff',
  'principal',
  'associate',
  'i',
  'ii',
  'iii',
  'iv',
  'the',
  'and',
  'of',
  'for',
  'in',
  'a',
  'with',
  'remote',
  'hybrid',
  'intern',
  'trainee',
]);

const tokens = (t: string) =>
  new Set(
    normalizeTitle(t)
      .split(' ')
      .filter(w => w && !STOP.has(w)),
  );

export type TitleMatch = {
  points: number;
  designation: string | null;
  kind: 'exact' | 'close' | 'family' | 'skill' | 'none';
};

/**
 * Compares a job title with the user's designations. Max 30.
 * exact phrase 30 · same family + most words 24 · word overlap 18 · same family 12 · title names one of your main skills 10.
 */
export function matchTitle(jobTitle: string, designations: string[], primarySkillInTitle: boolean): TitleMatch {
  const job = normalizeTitle(jobTitle);
  const jobTokens = tokens(jobTitle);
  const jobFamilies = roleFamilies(jobTitle);
  let best: TitleMatch = { points: 0, designation: null, kind: 'none' };
  const consider = (m: TitleMatch) => {
    if (m.points > best.points) best = m;
  };

  for (const d of designations) {
    const want = normalizeTitle(d)
      .replace(/\b(senior|junior|lead|staff|principal|associate)\b/g, '')
      .trim();
    if (!want) continue;
    if (` ${job} `.includes(` ${want} `)) {
      consider({ points: 30, designation: d, kind: 'exact' });
      continue;
    }
    const wantTokens = tokens(d);
    const shared = [...wantTokens].filter(w => jobTokens.has(w)).length;
    const overlap = wantTokens.size ? shared / wantTokens.size : 0;
    const sameFamily = [...roleFamilies(d)].some(f => f !== 'software' && jobFamilies.has(f));
    if (sameFamily && overlap >= 0.5) consider({ points: 24, designation: d, kind: 'close' });
    else if (overlap >= 0.67 && shared >= 2) consider({ points: 18, designation: d, kind: 'close' });
    else if (sameFamily) consider({ points: 12, designation: d, kind: 'family' });
  }
  if (best.points < 10 && primarySkillInTitle && /\b(developer|engineer)\b/.test(job)) {
    best = { points: 10, designation: null, kind: 'skill' };
  }
  return best;
}

/* ---------------- experience requirement ---------------- */

const NUMBER_WORDS: Record<string, string> = {
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  eleven: '11',
  twelve: '12',
};

const YEARS = /(\d+(?:\.\d+)?)\s*(?:(?:-|to)\s*(\d+(?:\.\d+)?)\s*)?\+?\s*(years?|yrs?|months?)\b/g;

export type ExperienceRequirement = {
  minMonths: number;
  maxMonths: number | null;
  preferred: boolean;
  evidence: string;
};

/**
 * Finds "3+ years of experience", "2-5 yrs", "minimum six months" in a description.
 * Skips degree durations ("4 year degree") and company age ("operating for 10 years").
 * Returns the strictest non-preferred requirement, else the strictest preferred one.
 */
export function extractExperience(text: string): ExperienceRequirement | null {
  const s = simplifyKeepDigits(text);
  const found: ExperienceRequirement[] = [];
  for (const m of s.matchAll(YEARS)) {
    const before = s.slice(Math.max(0, m.index - 65), m.index);
    const after = s.slice(m.index + m[0].length, m.index + m[0].length + 80);
    if (/^\s*(degree|bachelor|master|program|course|university|college|diploma|warranty|contract)/.test(after))
      continue;
    if (
      /(company|business|founded|established|operating|serving|history|industry leader|in business)[^.]{0,30}$/.test(
        before,
      ) &&
      !/^\s*of experience/.test(after)
    )
      continue;
    if (!/(experience|exp\b|required|requires|minimum|at least|min\b|relevant|hands on|working)/.test(before + after))
      continue;
    const unit = m[3]!.startsWith('month') ? 1 : 12;
    const min = Math.round(Number(m[1]) * unit);
    const max = m[2] ? Math.round(Number(m[2]) * unit) : null;
    if (min > 30 * 12) continue;
    found.push({
      minMonths: min,
      maxMonths: max,
      preferred: /(preferred|ideally|desirable|nice to have|a plus|bonus|good to have)/.test(before + after),
      evidence: s.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30).trim(),
    });
  }
  const pick = (list: ExperienceRequirement[]) => list.sort((a, b) => b.minMonths - a.minMonths)[0] ?? null;
  return pick(found.filter(f => !f.preferred)) ?? pick(found.filter(f => f.preferred));
}

function simplifyKeepDigits(text: string): string {
  return simplify(
    text
      .replace(/[–—]/g, '-')
      .replace(/(\d)\.(\d)/g, '$1dot$2') // keep "2.5" intact through simplify
      .replace(/(\d)\s*-\s*(\d)/g, '$1 to $2')
      .replace(/\+/g, ' plus '),
  )
    .replace(/(\d)dot(\d)/g, '$1.$2')
    .replace(/\bplus\b/g, '+')
    .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g, w => NUMBER_WORDS[w]!);
}
