import { describe, expect, it } from 'vitest';
import { inferWorkMode, parseSalaryText } from '@core/modules/jobs/infer';
import { canonicalJobHash } from '@core/modules/jobs/dedupe';
import { canonicalUrl, foldAccents, htmlToText } from '@core/modules/jobs/text';
import { countriesIn, remoteEligible } from '@core/modules/matching/location';
import { scoreJob, isRelevant, type MatchProfile, type ScorableJob } from '@core/modules/matching/score';
import { canonicalSkill, extractSkills } from '@core/modules/matching/skills';
import { extractExperience, matchTitle, titleLevel } from '@core/modules/matching/title';

const NOW = new Date('2026-12-19T12:00:00Z');

const profile: MatchProfile = {
  designations: ['React Native Developer', 'Frontend Developer'],
  skills: ['React Native', 'ReactJS', 'TypeScript', 'JavaScript', 'Redux', 'Node', 'Git'],
  experienceMonths: 36,
  country: 'in',
  cities: ['Bengaluru', 'Gurugram'],
  workModes: ['remote', 'hybrid'],
  salaryMin: 1_200_000,
  salaryMax: 2_400_000,
  salaryCurrency: 'INR',
  salaryPeriod: 'year',
  relocate: false,
};

const job = (over: Partial<ScorableJob>): ScorableJob => ({
  title: 'React Native Developer',
  description: 'Build our mobile app with React Native, TypeScript and Redux. 2+ years of experience required.',
  location: 'Bangalore, India',
  workMode: 'hybrid',
  salaryMin: null,
  salaryMax: null,
  salaryCurrency: null,
  salaryPeriod: null,
  postedAt: new Date('2026-12-17T00:00:00Z'),
  ...over,
});

describe('skills', () => {
  it('canonicalizes what users type', () => {
    expect(canonicalSkill('ReactJS')).toBe('react');
    expect(canonicalSkill('React.js')).toBe('react');
    expect(canonicalSkill('Node')).toBe('node.js');
    expect(canonicalSkill('Postgres')).toBe('postgresql');
    expect(canonicalSkill('Some Niche Tool')).toBe('some niche tool');
  });

  it('does not inflate or confuse look-alike words', () => {
    expect([...extractSkills('React React.js ReactJS')]).toEqual(['react']);
    expect(extractSkills('JavaScript required').has('java')).toBe(false);
    expect(extractSkills('Join our Academy and Sales Platform team').size).toBe(0);
    expect(extractSkills('React Native app').has('react')).toBe(false);
    expect([...extractSkills('C# C++ .NET')].sort()).toEqual(['.net', 'c#', 'c++']);
    expect(extractSkills('we go to market fast').has('go')).toBe(false);
  });
});

describe('experience extraction', () => {
  it('reads ranges, words and preferences', () => {
    expect(extractExperience('1 to 3 years experience. A 4 year degree is required.')).toMatchObject({
      minMonths: 12,
      maxMonths: 36,
    });
    expect(extractExperience('0-2 years of experience')).toMatchObject({ minMonths: 0, maxMonths: 24 });
    expect(extractExperience('Five years of experience preferred')).toMatchObject({ minMonths: 60, preferred: true });
    expect(extractExperience('Minimum 2.5 years of hands on experience')).toMatchObject({ minMonths: 30 });
  });

  it('ignores degree length and company age', () => {
    expect(extractExperience('We have been operating for 10 years. 4 year degree.')).toBeNull();
  });
});

describe('titles', () => {
  it('scores designations', () => {
    expect(matchTitle('Senior React Native Developer', ['React Native Developer'], false).kind).toBe('exact');
    expect(matchTitle('SDE II - Frontend', ['Frontend Developer'], false).points).toBeGreaterThanOrEqual(12);
    expect(matchTitle('Accountant', ['Frontend Developer'], false).points).toBe(0);
  });

  it('reads seniority', () => {
    expect(titleLevel('Software Engineer Intern')).toBe(0);
    expect(titleLevel('Sr. Frontend Engineer')).toBe(3);
    expect(titleLevel('Staff Engineer')).toBe(4);
    expect(titleLevel('Engineering Manager')).toBe(5);
    expect(titleLevel('Frontend Developer')).toBe(2);
  });
});

describe('remote eligibility', () => {
  it('detects restrictions and openness', () => {
    expect(remoteEligible('Remote - US only', '', 'in').eligible).toBe(false);
    expect(remoteEligible('Remote', 'You must be based in the United Kingdom.', 'in').eligible).toBe(false);
    expect(remoteEligible('Worldwide', '', 'in').eligible).toBe(true);
    expect(remoteEligible('Remote (India)', '', 'in').eligible).toBe(true);
    expect(remoteEligible('APAC', '', 'in').eligible).toBe(true);
    expect(remoteEligible('Remote', 'Join us and help us build the future.', 'in').eligible).toBeNull();
    expect(remoteEligible('REMOTE US', '', 'in').eligible).toBe(false);
  });

  it('places locations in countries, including state codes', () => {
    expect([...countriesIn('Sunnyvale, CA')]).toEqual(['us']);
    expect([...countriesIn('Toronto, ON')]).toEqual(['ca']);
    expect([...countriesIn('Chennai, TN')]).toEqual(['in']);
    expect([...countriesIn('Springfield, IN')]).toEqual([]); // IN is read as India, never Indiana
    expect([...countriesIn('San Juan, Puerto Rico')]).toEqual(['pr']);
  });
});

describe('scoreJob', () => {
  it('a clear fit is qualified, with reasons', () => {
    const r = scoreJob(job({}), profile, NOW);
    expect(r.bucket).toBe('qualified');
    expect(r.matchedSkills).toEqual(expect.arrayContaining(['react native', 'typescript', 'redux']));
    expect(r.reasons.map(x => x.factor)).toEqual(['skills', 'title', 'experience', 'location', 'salary', 'freshness']);
  });

  it('an unrelated role is rejected', () => {
    expect(
      scoreJob(job({ title: 'Civil Site Engineer', description: 'AutoCAD, site supervision.' }), profile, NOW).bucket,
    ).toBe('rejected');
  });

  it('remote restricted to another country is rejected', () => {
    const r = scoreJob(job({ workMode: 'remote', location: 'Remote - US only' }), profile, NOW);
    expect(r.bucket).toBe('rejected');
  });

  it('a big seniority or experience gap drops the score', () => {
    const fit = scoreJob(job({}), profile, NOW).score;
    const staff = scoreJob(
      job({ title: 'Staff React Native Engineer', description: 'React Native. 10+ years of experience required.' }),
      profile,
      NOW,
    ).score;
    expect(staff).toBeLessThan(fit - 25);
  });

  it('on-site abroad is rejected unless the user can relocate', () => {
    const abroad = job({ location: 'Berlin, Germany', workMode: 'office' });
    expect(scoreJob(abroad, profile, NOW).bucket).toBe('rejected');
  });

  it('salary below the minimum costs points, unknown salary is neutral', () => {
    const low = scoreJob(
      job({ salaryMin: 400_000, salaryMax: 600_000, salaryCurrency: 'INR', salaryPeriod: 'year' }),
      profile,
      NOW,
    );
    expect(low.reasons.find(r => r.factor === 'salary')!.points).toBe(0);
    expect(scoreJob(job({}), profile, NOW).reasons.find(r => r.factor === 'salary')!.points).toBe(3);
  });

  it('relevance pre-filter keeps related titles only', () => {
    const skills = ['react native', 'react', 'typescript'];
    expect(isRelevant('Mobile Engineer (React Native)', profile, skills)).toBe(true);
    expect(isRelevant('Account Executive', profile, skills)).toBe(false);
    expect(isRelevant('Head of Finance', profile, skills)).toBe(false);
  });
});

describe('job text helpers', () => {
  it('folds accents without ICU', () => {
    expect(foldAccents('Karāchi Zürich São Paulo')).toBe('Karachi Zurich Sao Paulo');
  });

  it('converts HTML, including escaped HTML', () => {
    expect(htmlToText('<p>Hello&nbsp;<b>world</b></p><ul><li>One</li><li>Two</li></ul>')).toBe(
      'Hello world\n\n• One\n• Two',
    );
    expect(htmlToText('&lt;p&gt;Escaped&lt;/p&gt;')).toBe('Escaped');
  });

  it('canonicalizes URLs', () => {
    expect(canonicalUrl('http://Jobs.Lever.co/acme/123/?utm_source=x&b=2&a=1#apply')).toBe(
      'https://jobs.lever.co/acme/123?a=1&b=2',
    );
  });

  it('infers work mode', () => {
    expect(inferWorkMode({ declared: 'onsite' })).toBe('office');
    expect(inferWorkMode({ location: 'Remote, India' })).toBe('remote');
    expect(inferWorkMode({ description: 'Work from home is not permitted.' })).toBe('office');
    expect(inferWorkMode({ description: 'You will maintain remote servers.' })).toBeNull();
    expect(inferWorkMode({ description: 'Hybrid: 3 days a week in office.' })).toBe('hybrid');
  });

  it('parses salary text in LPA, k and monthly forms', () => {
    expect(parseSalaryText('CTC: ₹12-18 LPA')).toMatchObject({
      min: 1_200_000,
      max: 1_800_000,
      currency: 'INR',
      period: 'year',
    });
    expect(parseSalaryText('Salary $120k - $150k per year')).toMatchObject({
      min: 120_000,
      max: 150_000,
      currency: 'USD',
    });
    expect(parseSalaryText('Stipend: Rs. 25,000 per month')).toMatchObject({
      min: 25_000,
      currency: 'INR',
      period: 'month',
    });
    expect(parseSalaryText('We have 200 employees and 5+ years of history')).toBeNull();
  });

  it('dedupe hash ignores case, accents, legal suffixes and location noise', () => {
    const a = canonicalJobHash({
      company: 'Acme Technologies Pvt. Ltd.',
      title: 'Senior React Native Developer (Remote)',
      location: 'Bengaluru, India',
    });
    const b = canonicalJobHash({ company: 'ACME', title: 'Senior React Native Developer', location: 'Bangalore' });
    expect(a).toBe(b);
    expect(canonicalJobHash({ company: 'Acme', title: 'Backend Developer', location: 'Pune' })).not.toBe(a);
  });
});
