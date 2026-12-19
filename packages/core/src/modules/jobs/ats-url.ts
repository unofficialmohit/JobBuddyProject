import type { AtsType } from '@core/modules/jobs/types';

/** What a careers or job URL points at. `jobId` is set when the link is a single posting. */
export type AtsLink = { type: AtsType; slug: string; jobId: string | null };

/**
 * Recognises job board links:
 *   job-boards.greenhouse.io/acme/jobs/123 · boards.eu.greenhouse.io/acme · boards.greenhouse.io/embed/job_board?for=acme
 *   jobs.lever.co/acme/<uuid> · jobs.eu.lever.co/acme
 *   jobs.ashbyhq.com/acme/<uuid>
 *   acme.wd5.myworkdayjobs.com/en-US/External/job/Pune/Engineer_R123 → slug "acme/wd5/External", jobId "/job/Pune/Engineer_R123"
 */
export function parseAtsUrl(raw: string): AtsLink | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase();
  const parts = u.pathname.split('/').filter(Boolean);

  if (/^(job-boards|boards)(\.eu)?\.greenhouse\.io$/.test(host)) {
    const embedFor = u.searchParams.get('for');
    if (parts[0] === 'embed')
      return embedFor ? { type: 'greenhouse', slug: embedFor, jobId: u.searchParams.get('token') } : null;
    if (!parts[0]) return null;
    const jobId = parts[1] === 'jobs' && /^\d+$/.test(parts[2] ?? '') ? parts[2]! : u.searchParams.get('gh_jid');
    return { type: 'greenhouse', slug: parts[0], jobId };
  }

  if (/^jobs(\.eu)?\.lever\.co$/.test(host) && parts[0]) {
    const jobId = /^[0-9a-f-]{36}$/i.test(parts[1] ?? '') ? parts[1]! : null;
    return { type: 'lever', slug: parts[0], jobId };
  }

  if (host === 'jobs.ashbyhq.com' && parts[0]) {
    const jobId = /^[0-9a-f-]{36}$/i.test(parts[1] ?? '') ? parts[1]! : null;
    return { type: 'ashby', slug: decodeURIComponent(parts[0]), jobId };
  }

  const wd = /^([\w-]+)\.(wd[\w-]*)\.myworkdayjobs\.com$/.exec(host);
  if (wd) {
    const rest = /^[a-z]{2}-[A-Z]{2}$/.test(parts[0] ?? '') ? parts.slice(1) : parts;
    if (!rest[0]) return null;
    const jobAt = rest.indexOf('job');
    return {
      type: 'workday',
      slug: `${wd[1]}/${wd[2]}/${rest[0]}`,
      jobId: jobAt > 0 ? `/${rest.slice(jobAt).join('/')}` : null,
    };
  }
  return null;
}
