import type { CoreDeps } from '@jobbuddy/core';

type FetchLike = NonNullable<CoreDeps['fetch']>;

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

const OKTA_JOBS = [
  {
    id: 1,
    title: 'Senior Frontend Engineer',
    absolute_url: 'https://job-boards.greenhouse.io/okta/jobs/1',
    location: { name: 'Bengaluru, India' },
  },
  {
    id: 2,
    title: 'Account Executive',
    absolute_url: 'https://job-boards.greenhouse.io/okta/jobs/2',
    location: { name: 'Mumbai, India' },
  },
];

const OKTA_DETAIL: Record<string, unknown> = {
  '1': {
    ...OKTA_JOBS[0],
    content: '&lt;p&gt;Hybrid role. Build UI with React, TypeScript and Redux. 3+ years of experience.&lt;/p&gt;',
    first_published: daysAgo(2),
  },
};

const REMOTIVE = {
  jobs: [
    {
      id: 11,
      url: 'https://remotive.com/remote-jobs/software-dev/frontend-developer-11',
      title: 'Frontend Developer',
      company_name: 'Stateside',
      candidate_required_location: 'USA only',
      publication_date: daysAgo(1),
      description: '<p>React and TypeScript. 2+ years of experience.</p>',
    },
    {
      // the Okta job again, from an aggregator: stored once
      id: 12,
      url: 'https://remotive.com/remote-jobs/software-dev/okta-12',
      title: 'Senior Frontend Engineer',
      company_name: 'Okta Inc.',
      candidate_required_location: 'Bengaluru, India',
      publication_date: daysAgo(2),
      description: '<p>React</p>',
    },
  ],
};

const REMOTEOK = [
  { legal: 'terms' },
  {
    id: '21',
    position: 'React Developer',
    company: 'Anywhere Labs',
    location: 'Worldwide',
    description: 'React, TypeScript, Redux and Node. 2+ years of experience.',
    url: 'https://remoteok.com/remote-jobs/21',
    epoch: Math.floor(Date.now() / 1000) - 3600,
  },
];

/** Fixture network for a full refresh: a few real-looking jobs, every other source answers empty. */
function respond(url: string): Response {
  if (/boards-api\.greenhouse\.io\/v1\/boards\/okta\/jobs$/.test(url)) return json({ jobs: OKTA_JOBS });
  const detail = /boards-api\.greenhouse\.io\/v1\/boards\/okta\/jobs\/(\d+)$/.exec(url);
  if (detail) return OKTA_DETAIL[detail[1]!] ? json(OKTA_DETAIL[detail[1]!]) : new Response('', { status: 404 });
  if (url.includes('remotive.com')) return json(REMOTIVE);
  if (url.includes('remoteok.com')) return json(REMOTEOK);
  if (/lever\.co/.test(url)) return json([]);
  if (url.includes('weworkremotely.com')) return new Response('<rss></rss>', { status: 200 });
  if (url.includes('hn.algolia.com')) return json({ hits: [] });
  if (url.includes('myworkdayjobs.com')) return json({ jobPostings: [], facets: [] });
  return json({ jobs: [], data: [] });
}

export const jobsFetch: FetchLike = url => Promise.resolve(respond(url));
