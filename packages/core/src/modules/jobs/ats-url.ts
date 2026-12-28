import type { AtsType } from '@core/modules/jobs/types';

/** What a careers or job URL points at. `jobId` is set when the link is a single posting. */
export type AtsLink = { type: AtsType; slug: string; jobId: string | null };

/** The address of a Workday tenant: "acme" + "wd5" → acme.wd5.myworkdayjobs.com, and with just "wd" acme.myworkdayjobs.com. */
export const workdayHost = (tenant: string, wd: string) => `${tenant}${wd === 'wd' ? '' : `.${wd}`}.myworkdayjobs.com`;

/**
 * Recognises job board links:
 *   job-boards.greenhouse.io/acme/jobs/123 · boards.eu.greenhouse.io/acme · boards.greenhouse.io/embed/job_board?for=acme
 *   jobs.lever.co/acme/<uuid> · jobs.eu.lever.co/acme
 *   jobs.ashbyhq.com/acme/<uuid>
 *   apply.workable.com/acme/j/ABC123 · acme.workable.com · pinpoint: acme.pinpointhq.com/en/postings/<uuid>
 *   acme.recruitee.com/o/frontend-engineer · jobs.smartrecruiters.com/Acme/744000012345678-engineer
 *   acme.teamtailor.com/jobs/8909987-designer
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

  if (host === 'apply.workable.com' && parts[0] && parts[0] !== 'j' && parts[0] !== 'api') {
    const jobId = parts[1] === 'j' && /^[A-Z0-9]{6,12}$/i.test(parts[2] ?? '') ? parts[2]!.toUpperCase() : null;
    return { type: 'workable', slug: parts[0], jobId };
  }
  const wk = /^([\w-]+)\.workable\.com$/.exec(host);
  if (wk && !['apply', 'www', 'jobs', 'help', 'resources'].includes(wk[1]!)) {
    const jobId = parts[0] === 'j' && /^[A-Z0-9]{6,12}$/i.test(parts[1] ?? '') ? parts[1]!.toUpperCase() : null;
    return { type: 'workable', slug: wk[1]!, jobId };
  }

  const pp = /^([\w-]+)\.pinpointhq\.com$/.exec(host);
  if (pp && pp[1] !== 'www') {
    const at = parts.indexOf('postings');
    const jobId = at >= 0 && /^[0-9a-f-]{36}$/i.test(parts[at + 1] ?? '') ? parts[at + 1]! : null;
    return { type: 'pinpoint', slug: pp[1]!, jobId };
  }

  const rc = /^([\w-]+)\.recruitee\.com$/.exec(host);
  if (rc && !['www', 'app', 'api', 'support'].includes(rc[1]!)) {
    return { type: 'recruitee', slug: rc[1]!, jobId: parts[0] === 'o' && parts[1] ? parts[1] : null };
  }

  if (/^(jobs|careers)\.smartrecruiters\.com$/.test(host) && parts[0]) {
    const id = /^(\d{6,})/.exec(parts[1] ?? '');
    return { type: 'smartrecruiters', slug: decodeURIComponent(parts[0]), jobId: id ? id[1]! : null };
  }

  const tt = /^([\w-]+)\.teamtailor\.com$/.exec(host);
  if (tt && !['www', 'app', 'api', 'support', 'status', 'docs'].includes(tt[1]!)) {
    const id = parts[0] === 'jobs' ? /^(\d+)/.exec(parts[1] ?? '') : null;
    return { type: 'teamtailor', slug: tt[1]!, jobId: id ? id[1]! : null };
  }

  // some tenants have no data centre in their address: nxp.myworkdayjobs.com → "nxp/wd/careers"
  const wd = /^(?!www\.)([\w-]+)(?:\.(wd[\w-]*))?\.myworkdayjobs\.com$/.exec(host);
  if (wd) {
    const rest = /^[a-z]{2}-[A-Z]{2}$/.test(parts[0] ?? '') ? parts.slice(1) : parts;
    if (!rest[0]) return null;
    const jobAt = rest.indexOf('job');
    return {
      type: 'workday',
      slug: `${wd[1]}/${wd[2] ?? 'wd'}/${rest[0]}`,
      jobId: jobAt > 0 ? `/${rest.slice(jobAt).join('/')}` : null,
    };
  }
  return null;
}
