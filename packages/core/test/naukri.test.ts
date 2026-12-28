import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { naukri, naukriSearchUrl, parseNaukri } from '@core/modules/jobs/sources/naukri';
import type { SourceContext } from '@core/modules/jobs/types';

const fixture: unknown = JSON.parse(readFileSync(new URL('./fixtures/naukri_api.json', import.meta.url), 'utf8'));

describe('naukri', () => {
  it('builds the search page url', () => {
    expect(naukriSearchUrl('React Native Developer', 'Bengaluru')).toBe(
      'https://www.naukri.com/react-native-developer-jobs-in-bengaluru?k=React+Native+Developer&l=Bengaluru',
    );
    expect(naukriSearchUrl('C++ Dev', null)).toBe('https://www.naukri.com/c-dev-jobs?k=C%2B%2B+Dev');
  });

  it('maps the search json to jobs', () => {
    const jobs = parseNaukri(fixture, new Date('2026-12-20T00:00:00Z'));
    expect(jobs).toHaveLength(2);
    expect(jobs[0]).toMatchObject({
      source: 'naukri',
      externalId: '271220001234',
      title: 'React Native Developer',
      company: 'Acme Technologies',
      location: 'Bengaluru',
    });
    expect(jobs[0]?.url).toMatch(/^https:\/\/www\.naukri\.com\/job-listings-react-native/);
    expect(jobs[0]?.postedAt).toEqual(new Date(1766102400000));
    expect(jobs[1]?.salaryMin).toBeNull();
    expect(jobs[1]?.postedAt?.toISOString()).toBe('2026-12-18T00:00:00.000Z');
  });

  it('reads through the browser, filters, and reports its error', async () => {
    const urls: string[] = [];
    const base = {
      query: { designations: ['A', 'B', 'C'], skills: [], country: 'in', cities: ['Pune'], workModes: [] },
      relevant: (t: string) => /developer/i.test(t),
      log: () => undefined,
    } as unknown as SourceContext;
    const ok = {
      ...base,
      browser: {
        fetchCaptured: (url: string) => {
          urls.push(url);
          return Promise.resolve(JSON.stringify(fixture));
        },
        fetchPage: () => Promise.reject(new Error('not used')),
      },
    };
    const jobs = await naukri.fetchJobs(ok);
    expect(urls).toHaveLength(2);
    expect(jobs.map(j => j.title)).toEqual(['React Native Developer']);
    const refuse = () => Promise.reject(new Error('Naukri asked for a captcha'));
    const bad = { ...base, browser: { fetchCaptured: refuse, fetchPage: refuse } };
    await expect(naukri.fetchJobs(bad)).rejects.toThrow('captcha');
  });
});
