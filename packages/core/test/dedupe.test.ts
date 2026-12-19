import { describe, expect, it } from 'vitest';
import { canonicalJobHash, dedupeBatch, findSameOpening, gapsToFill, sameOpening } from '@core/modules/jobs/dedupe';
import type { NormalizedJob } from '@core/modules/jobs/types';

const job = (over: Partial<NormalizedJob>): NormalizedJob => ({
  source: 'remotive',
  externalId: Math.random().toString(36),
  company: 'Acme',
  title: 'Frontend Developer',
  location: 'Worldwide',
  workMode: 'remote',
  salaryMin: null,
  salaryMax: null,
  salaryCurrency: null,
  salaryPeriod: null,
  description: 'React role',
  url: 'https://example.com/job',
  postedAt: null,
  ...over,
});

describe('duplicate jobs across boards', () => {
  it('company names fold legal suffixes, punctuation and case', () => {
    const names = ['Acme Inc.', 'ACME Ltd', 'Acme Pvt. Ltd.', 'Acme GmbH', 'Acme, LLC', 'acme'];
    const hashes = new Set(
      names.map(company => canonicalJobHash({ company, title: 'Backend Engineer', location: 'Pune' })),
    );
    expect(hashes.size).toBe(1);
  });

  it('titles fold case and punctuation but keep seniority', () => {
    expect(
      sameOpening(
        { title: 'Front-End Developer!', location: 'Pune', workMode: null },
        { title: 'front end developer', location: 'Pune', workMode: null },
      ),
    ).toBe(true);
    expect(
      sameOpening(
        { title: 'Senior Frontend Developer', location: 'Pune', workMode: null },
        { title: 'Junior Frontend Developer', location: 'Pune', workMode: null },
      ),
    ).toBe(false);
    expect(
      sameOpening(
        { title: 'Senior Frontend Developer', location: 'Pune', workMode: null },
        { title: 'Frontend Developer', location: 'Pune', workMode: null },
      ),
    ).toBe(false);
  });

  it('places must agree, unless one side is remote or empty', () => {
    const t = 'Data Engineer';
    expect(
      sameOpening(
        { title: t, location: 'Bengaluru, India', workMode: 'office' },
        { title: t, location: 'Bangalore', workMode: 'office' },
      ),
    ).toBe(true);
    expect(
      sameOpening(
        { title: t, location: 'Pune', workMode: 'office' },
        { title: t, location: 'Mumbai', workMode: 'office' },
      ),
    ).toBe(false);
    expect(
      sameOpening({ title: t, location: 'Pune', workMode: 'office' }, { title: t, location: null, workMode: null }),
    ).toBe(true);
    expect(
      sameOpening(
        { title: t, location: 'Pune', workMode: 'office' },
        { title: t, location: 'Anywhere', workMode: 'remote' },
      ),
    ).toBe(true);
  });

  it('one batch: the preferred source wins and gaps are filled from the other copies', () => {
    const batch = dedupeBatch([
      job({
        source: 'jooble',
        company: 'Acme Inc',
        location: 'Bengaluru',
        workMode: 'office',
        salaryMin: 100,
        salaryMax: 200,
        salaryCurrency: 'INR',
        salaryPeriod: 'year',
        description: 'x'.repeat(500),
        postedAt: new Date('2026-12-10'),
      }),
      job({
        source: 'greenhouse',
        company: 'Acme',
        location: 'Bangalore, India',
        workMode: 'office',
        description: 'short',
      }),
      job({ source: 'themuse', company: 'ACME Ltd.', location: 'Flexible / Remote', postedAt: new Date('2026-12-12') }),
    ]);
    expect(batch.size).toBe(1);
    const [only] = [...batch.values()];
    expect(only).toMatchObject({ source: 'greenhouse', salaryMin: 100, salaryCurrency: 'INR' });
    expect(only!.description.length).toBe(500);
    expect(only!.postedAt).toEqual(new Date('2026-12-10'));
  });

  it('one batch: different cities stay separate openings', () => {
    const batch = dedupeBatch([
      job({ location: 'Pune', workMode: 'office' }),
      job({ source: 'jooble', location: 'Mumbai', workMode: 'office' }),
    ]);
    expect(batch.size).toBe(2);
  });

  it('a stored job is found again from another board, and only its gaps are filled', () => {
    const stored = [
      { id: 'a', title: 'Frontend Developer', location: 'Worldwide', workMode: 'remote' as const, ...salaryless() },
    ];
    const incoming = job({
      source: 'devitjobs',
      location: 'London, United Kingdom',
      workMode: null,
      salaryMin: 60000,
      salaryMax: 70000,
      salaryCurrency: 'GBP',
      salaryPeriod: 'year',
      description: 'React role '.repeat(40),
    });
    expect(findSameOpening(incoming, stored)?.id).toBe('a');
    const gaps = gapsToFill(stored[0]!, incoming);
    expect(gaps).toMatchObject({ salaryMin: 60000, salaryCurrency: 'GBP' });
    expect(gaps).toHaveProperty('description');
    expect(gaps).not.toHaveProperty('location');
    expect(findSameOpening({ ...incoming, title: 'Backend Developer' }, stored)).toBeNull();
    expect(gapsToFill({ ...stored[0]!, ...incoming }, incoming)).toBeNull();
  });
});

function salaryless() {
  return {
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: null,
    salaryPeriod: null,
    description: 'React role',
    postedAt: null,
  };
}
