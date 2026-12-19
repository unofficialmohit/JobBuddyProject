import { compact, makeJob } from '@core/modules/jobs/sources/common';
import { htmlToText } from '@core/modules/jobs/text';
import type { JobSourceAdapter, SourceContext } from '@core/modules/jobs/types';
import { countryName } from '@core/modules/matching/location';

/* More job boards: Jooble and FindWork need a per-user API key. */

/** The place to search for: the first city the user named, else their country. */
const searchPlace = (ctx: SourceContext): string => ctx.query.cities[0] ?? countryName(ctx.query.country) ?? '';

/* ---------------- Jooble (needs API key) ---------------- */

type JoobleJob = {
  id?: string | number;
  title?: string;
  location?: string;
  snippet?: string;
  salary?: string;
  source?: string;
  type?: string;
  link?: string;
  company?: string;
  updated?: string;
};

export const jooble: JobSourceAdapter = {
  name: 'jooble',
  enabled: ctx => !!ctx.keys.jooble?.apiKey,
  async fetchJobs(ctx) {
    const key = encodeURIComponent(ctx.keys.jooble?.apiKey ?? '');
    const location = searchPlace(ctx);
    const out = [];
    for (const keywords of ctx.query.designations.slice(0, 3)) {
      for (const page of [1, 2]) {
        const data = await ctx.http.postJson<{ jobs?: JoobleJob[] }>(`https://jooble.org/api/${key}`, {
          keywords,
          location,
          page,
        });
        const jobs = data.jobs ?? [];
        for (const j of jobs) {
          const title = htmlToText(j.title);
          if (!ctx.relevant(title)) continue;
          const snippet = htmlToText(j.snippet);
          out.push(
            makeJob({
              source: 'jooble',
              externalId: j.id ?? j.link,
              company: j.company,
              title,
              location: j.location,
              description: j.salary?.trim() ? `Salary: ${j.salary.trim()}\n\n${snippet}` : snippet,
              url: j.link,
              postedAt: j.updated,
            }),
          );
        }
        if (jobs.length === 0) break;
      }
    }
    return compact(out);
  },
};

/* ---------------- FindWork (needs API key) ---------------- */

type FindworkJob = {
  id?: string | number;
  role?: string;
  company_name?: string;
  location?: string;
  remote?: boolean;
  url?: string;
  text?: string;
  date_posted?: string;
  employment_type?: string;
};

export const findwork: JobSourceAdapter = {
  name: 'findwork',
  enabled: ctx => !!ctx.keys.findwork?.apiKey,
  async fetchJobs(ctx) {
    const headers = { authorization: `Token ${ctx.keys.findwork?.apiKey ?? ''}` };
    const remoteOnly = ctx.query.workModes.length > 0 && ctx.query.workModes.every(m => m === 'remote');
    const city = ctx.query.cities[0];
    const out = [];
    for (const search of ctx.query.designations.slice(0, 3)) {
      const params = new URLSearchParams({ search, sort_by: 'relevance' });
      if (city) params.set('location', city);
      if (remoteOnly) params.set('remote', 'true');
      const data = await ctx.http.json<{ results?: FindworkJob[] }>(
        `https://findwork.dev/api/jobs/?${params.toString()}`,
        { headers },
      );
      for (const j of data.results ?? []) {
        if (!ctx.relevant(j.role ?? '')) continue;
        out.push(
          makeJob({
            source: 'findwork',
            externalId: j.id,
            company: j.company_name,
            title: j.role,
            location: j.location || (j.remote ? 'Remote' : null),
            declaredMode: j.remote ? 'remote' : null,
            description: htmlToText(j.text),
            url: j.url,
            postedAt: j.date_posted,
          }),
        );
      }
    }
    return compact(out);
  },
};
