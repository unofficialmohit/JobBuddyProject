import { skillLabel, type MatchBucket, type MatchReason, type Profile, type WorkMode } from '@jobbuddy/shared';
import { matchesCity, countriesIn, remoteEligible } from '@core/modules/matching/location';
import { canonicalSkill, extractSkills, mentionsSkill, SUPPORTING_SKILLS } from '@core/modules/matching/skills';
import {
  extractExperience,
  isNonTechTitle,
  levelForExperience,
  matchTitle,
  titleLevel,
} from '@core/modules/matching/title';

export type ScorableJob = {
  title: string;
  description: string;
  location: string | null;
  workMode: WorkMode | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  salaryPeriod: 'month' | 'year' | null;
  postedAt: Date | null;
};

export type MatchProfile = Pick<
  Profile,
  | 'designations'
  | 'skills'
  | 'experienceMonths'
  | 'country'
  | 'cities'
  | 'workModes'
  | 'salaryMin'
  | 'salaryMax'
  | 'salaryCurrency'
  | 'salaryPeriod'
  | 'relocate'
>;

export type MatchResult = {
  score: number;
  bucket: MatchBucket;
  reasons: MatchReason[];
  matchedSkills: string[];
  missingSkills: string[];
};

const BUCKET_LIMITS = { qualified: 70, review: 45 } as const;
const bucketFor = (score: number): MatchBucket =>
  score >= BUCKET_LIMITS.qualified ? 'qualified' : score >= BUCKET_LIMITS.review ? 'review' : 'rejected';

const years = (months: number) => {
  const y = Math.round((months / 12) * 10) / 10;
  return `${y} ${y === 1 ? 'year' : 'years'}`;
};

/** Profile skills in canonical form, computed once per user. */
export const canonicalSkills = (skills: string[]) => [...new Set(skills.map(canonicalSkill).filter(Boolean))];

/**
 * Explainable 0–100 fit score (PLAN §5.2):
 * title 30 · skills 35 · experience 15 · location / work mode 10 · salary 5 · freshness 5, minus penalties.
 * Missing data is never a mismatch: unknown factors get a neutral share of their points.
 */
export function scoreJob(
  job: ScorableJob,
  profile: MatchProfile,
  now = new Date(),
  profileSkills = canonicalSkills(profile.skills),
): MatchResult {
  const reasons: MatchReason[] = [];
  const add = (factor: MatchReason['factor'], points: number, max: number, text: string) =>
    reasons.push({ factor, points: Math.round(points), max, text });
  const text = `${job.title}\n${job.description}`;
  let cap = 100; // hard limits (e.g. not eligible to apply) cap the final score

  /* ---- skills (35) ---- */
  const jobSkills = extractSkills(text);
  const matched = profileSkills.filter(s => mentionsSkill(text, s));
  const primaryMatched = matched.filter(s => !SUPPORTING_SKILLS.has(s));
  const missing = [...jobSkills].filter(s => !matched.includes(s) && !SUPPORTING_SKILLS.has(s)).slice(0, 8);
  if (jobSkills.size === 0 && matched.length === 0) {
    add('skills', 14, 35, 'The posting lists no specific skills');
  } else {
    const relevantJobSkills = [...jobSkills].filter(s => !SUPPORTING_SKILLS.has(s));
    const coverage = relevantJobSkills.length
      ? primaryMatched.filter(s => jobSkills.has(s)).length / relevantJobSkills.length
      : 0;
    const depth = Math.min(primaryMatched.length / 3, 1);
    const pts = 35 * Math.min(1, 0.6 * coverage + 0.4 * depth + (matched.length - primaryMatched.length) * 0.03);
    add(
      'skills',
      pts,
      35,
      matched.length
        ? `You have ${matched.length} of the skills it mentions: ${matched.slice(0, 6).map(skillLabel).join(', ')}${missing.length ? ` · missing ${missing.slice(0, 4).map(skillLabel).join(', ')}` : ''}`
        : `None of your skills appear in the posting${missing.length ? ` (it asks for ${missing.slice(0, 4).join(', ')})` : ''}`,
    );
  }

  /* ---- title (30) ---- */
  const primaryInTitle = profileSkills.some(s => !SUPPORTING_SKILLS.has(s) && mentionsSkill(job.title, s));
  const title = matchTitle(job.title, profile.designations, primaryInTitle);
  const titleText = {
    exact: `Title matches "${title.designation}"`,
    close: `Title is close to "${title.designation}"`,
    family: `Same kind of role as "${title.designation}"`,
    skill: 'Title names one of your main skills',
    none: 'Title does not match your designations',
  }[title.kind];
  add('title', title.points, 30, titleText);
  if (isNonTechTitle(job.title) && title.points < 24) {
    add('penalty', -25, 0, 'Not a software role');
    cap = Math.min(cap, 40);
  } else if (title.points === 0 && primaryMatched.length === 0) {
    cap = Math.min(cap, 40);
  }

  /* ---- seniority (penalty only) ---- */
  const level = titleLevel(job.title);
  const mine = levelForExperience(profile.experienceMonths);
  if (level === 0 && profile.experienceMonths >= 24) add('penalty', -15, 0, 'Internship, below your experience');
  else if (level === 5 && mine < 4) add('penalty', -15, 0, 'Management role');
  else if (level - mine >= 2) add('penalty', -15, 0, 'Seniority well above your experience');
  else if (level - mine === 1) add('penalty', -5, 0, 'Seniority a step above your experience');

  /* ---- experience (15) ---- */
  const req = extractExperience(job.description);
  const have = profile.experienceMonths;
  if (!req) add('experience', 11, 15, 'No experience requirement stated');
  else if (have >= req.minMonths) {
    const over = req.maxMonths != null && have > req.maxMonths + 36;
    add(
      'experience',
      over ? 9 : 15,
      15,
      over
        ? `Asks for ${years(req.minMonths)}–${years(req.maxMonths!)}; you may be overqualified`
        : `Asks for ${years(req.minMonths)}, you have ${years(have)}`,
    );
  } else if (req.preferred || have >= req.minMonths - 12) {
    add(
      'experience',
      8,
      15,
      `Asks for ${years(req.minMonths)}${req.preferred ? ' (preferred)' : ''}, you have ${years(have)}`,
    );
  } else {
    add('experience', 0, 15, `Asks for ${years(req.minMonths)}, you have ${years(have)}`);
    if (req.minMonths - have >= 36) add('penalty', -10, 0, 'Experience gap of 3+ years');
  }

  /* ---- location / work mode (10) ---- */
  const wants = new Set(profile.workModes);
  const loc = job.location ?? '';
  if (job.workMode === 'remote') {
    const elig = remoteEligible(loc, job.description, profile.country);
    if (elig.eligible === false) {
      add('location', 0, 10, `Remote, but not open to your country (${elig.evidence})`);
      cap = Math.min(cap, 44);
    } else if (wants.has('remote')) {
      add(
        'location',
        elig.eligible ? 10 : 8,
        10,
        elig.eligible ? `Remote, ${elig.evidence}` : 'Remote (eligible countries not stated)',
      );
    } else add('location', 5, 10, 'Remote role; you prefer working on site');
  } else if (loc) {
    const city = matchesCity(loc, profile.cities);
    const countries = countriesIn(loc);
    const modeOk = job.workMode == null || wants.has(job.workMode);
    const mode = job.workMode === 'hybrid' ? 'Hybrid' : job.workMode === 'office' ? 'On-site' : 'Located';
    if (city)
      add('location', modeOk ? 10 : 6, 10, `${mode} in ${city}${modeOk ? '' : ', not your preferred work mode'}`);
    else if (countries.size && !countries.has(profile.country)) {
      add('location', 0, 10, `${mode} in ${loc}, outside your country`);
      cap = Math.min(cap, profile.relocate ? 69 : 44);
    } else if (countries.has(profile.country))
      add(
        'location',
        profile.relocate ? 7 : 4,
        10,
        `${mode} in ${loc}${profile.relocate ? ' (you can relocate)' : ', not one of your cities'}`,
      );
    // a place we can't place: probably abroad when it isn't a known city of the user's country
    else add('location', 3, 10, `${mode} in ${loc}`);
  } else add('location', 5, 10, 'Location not stated');

  /* ---- salary (5) ---- */
  if (job.salaryMin == null && job.salaryMax == null) add('salary', 3, 5, 'Salary not stated');
  else if (profile.salaryMin == null && profile.salaryMax == null)
    add('salary', 3, 5, 'Salary listed; set your range to compare');
  // another currency: the range is not compared, and the job neither gains nor loses for it
  else if (job.salaryCurrency && job.salaryCurrency !== profile.salaryCurrency)
    add('salary', 3, 5, `Paid in ${job.salaryCurrency}; your range (${profile.salaryCurrency}) is not applied`);
  else {
    const toYear = (v: number | null, p: 'month' | 'year' | null) => (v == null ? null : p === 'month' ? v * 12 : v);
    const jobHi = toYear(job.salaryMax ?? job.salaryMin, job.salaryPeriod);
    const jobLo = toYear(job.salaryMin ?? job.salaryMax, job.salaryPeriod);
    const wantLo = toYear(profile.salaryMin, profile.salaryPeriod);
    const wantHi = toYear(profile.salaryMax, profile.salaryPeriod);
    if (wantLo != null && jobHi != null && jobHi < wantLo) add('salary', 0, 5, 'Pays below your minimum');
    else if (wantHi != null && jobLo != null && jobLo > wantHi * 1.5) add('salary', 4, 5, 'Pays well above your range');
    else add('salary', 5, 5, 'Salary fits your range');
  }

  /* ---- freshness (5) ---- */
  if (!job.postedAt) add('freshness', 2, 5, 'Posting date unknown');
  else {
    const days = Math.max(0, (now.getTime() - job.postedAt.getTime()) / 86_400_000);
    const pts = days <= 3 ? 5 : days <= 7 ? 4 : days <= 14 ? 3 : days <= 30 ? 2 : 0;
    add(
      'freshness',
      pts,
      5,
      days < 1 ? 'Posted today' : `Posted ${Math.round(days)} ${Math.round(days) === 1 ? 'day' : 'days'} ago`,
    );
  }

  const raw = reasons.reduce((sum, r) => sum + r.points, 0);
  const score = Math.max(0, Math.min(cap, Math.round(raw)));
  return { score, bucket: bucketFor(score), reasons, matchedSkills: matched, missingSkills: missing };
}

/**
 * Cheap relevance test used before storing a job: does its title look like something this user wants?
 * Boards return every opening (sales, finance…); only roughly relevant ones are kept.
 */
export function isRelevant(title: string, profile: Pick<Profile, 'designations'>, profileSkills: string[]): boolean {
  if (isNonTechTitle(title)) return false;
  const primaryInTitle = profileSkills.some(s => !SUPPORTING_SKILLS.has(s) && mentionsSkill(title, s));
  return matchTitle(title, profile.designations, primaryInTitle).points >= 10;
}
