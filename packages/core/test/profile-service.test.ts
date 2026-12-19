import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { profileSchema } from '@jobbuddy/shared';
import { servicesOn } from '@core-test/helpers';

let s: Awaited<ReturnType<typeof servicesOn>>;
beforeAll(async () => {
  s = await servicesOn();
});
afterAll(() => s.handle.close());

const base = {
  name: ' Asha Rao ',
  designations: ['Backend Engineer', 'Backend Engineer', 'Platform Engineer'],
  skills: ['Node.js', 'PostgreSQL'],
  experienceMonths: 40,
  workModes: ['remote'],
};

describe('profile validation', () => {
  it('trims, dedupes chips and fills defaults', () => {
    const p = profileSchema.parse(base);
    expect(p.name).toBe('Asha Rao');
    expect(p.designations).toHaveLength(2);
    expect(p).toMatchObject({
      country: 'in',
      salaryCurrency: 'INR',
      salaryPeriod: 'year',
      jobTypes: ['full_time'],
      relocate: false,
      cities: [],
    });
  });

  it('lowercases the country and uppercases the currency', () => {
    const p = profileSchema.parse({ ...base, country: 'GB', salaryCurrency: 'gbp' });
    expect(p.country).toBe('gb');
    expect(p.salaryCurrency).toBe('GBP');
  });

  it.each([
    ['empty name', { name: ' ' }],
    ['no designations', { designations: [] }],
    ['no skills', { skills: [] }],
    ['no work modes', { workModes: [] }],
    ['bad country', { country: 'India' }],
    ['negative experience', { experienceMonths: -1 }],
    ['fractional experience', { experienceMonths: 1.5 }],
    ['min above max salary', { salaryMin: 10, salaryMax: 5 }],
    ['bad link', { links: { linkedin: 'not a url' } }],
  ])('rejects %s', (_label, patch) => {
    expect(profileSchema.safeParse({ ...base, ...patch }).success).toBe(false);
  });
});

describe('profile service', () => {
  it('returns null before a profile is saved', async () => {
    const u = await s.auth.signup({ email: 'p0@example.com', password: 'longpassword1' });
    expect(await s.profile.get(u.user.id)).toBeNull();
  });

  it('saves, reads back, and updates in place', async () => {
    const u = (await s.auth.signup({ email: 'p1@example.com', password: 'longpassword1' })).user.id;
    const saved = await s.profile.save(u, profileSchema.parse({ ...base, phone: '+91 99999 00000' }));
    expect(saved.phone).toBe('+91 99999 00000');
    expect(await s.profile.get(u)).toEqual(saved);

    const next = await s.profile.save(u, profileSchema.parse({ ...base, cities: ['Pune'], relocate: true }));
    expect(next.phone).toBeUndefined();
    expect(next).toMatchObject({ cities: ['Pune'], relocate: true });
    expect(await s.profile.get(u)).toEqual(next);
  });

  it('keeps profiles apart per user', async () => {
    const a = (await s.auth.signup({ email: 'p2@example.com', password: 'longpassword1' })).user.id;
    const b = (await s.auth.signup({ email: 'p3@example.com', password: 'longpassword1' })).user.id;
    await s.profile.save(a, profileSchema.parse({ ...base, name: 'A' }));
    expect(await s.profile.get(b)).toBeNull();
  });
});
