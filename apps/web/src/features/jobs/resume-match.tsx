'use client';

import Link from 'next/link';
import { useState } from 'react';
import { cn } from 'cn';
import type { ResumeMatch } from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import { NativeSelect } from '@web/components/common/native-select';
import { Block } from '@web/components/common/workspace';
import { Button } from '@web/components/ui/button';
import { useSettings } from '@web/features/account/api';
import { useResumeMatch, useResumeMatches } from '@web/features/outreach/api';
import { useResumes } from '@web/features/resumes/api';
import { tx } from '@web/i18n';

const IMPORTANCE_ORDER = { high: 0, medium: 1, low: 2 } as const;
const IMPORTANCE_TONE = {
  high: 'bg-destructive/10 text-destructive',
  medium: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  low: 'bg-muted text-muted-foreground',
} as const;

function MatchResult({ match }: { match: ResumeMatch }) {
  const gaps = [...match.gaps].sort((a, b) => IMPORTANCE_ORDER[a.importance] - IMPORTANCE_ORDER[b.importance]);
  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm">
        <span className="tabular text-lg font-semibold">{Math.round(match.score)}</span>
        <span className="text-muted-foreground"> {tx('direct.match.outOf')}</span>
        <span className="mt-1 block max-w-[65ch] text-muted-foreground">{match.summary}</span>
      </p>

      {match.strengths.length ? (
        <div className="flex flex-col gap-1.5">
          <h4 className="text-sm font-medium">{tx('direct.match.strengths')}</h4>
          <ul className="list-disc pl-5 text-sm text-muted-foreground">
            {match.strengths.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <h4 className="text-sm font-medium">{tx('direct.match.gaps')}</h4>
        {gaps.length ? (
          <ul className="flex flex-col gap-2">
            {gaps.map((g, i) => (
              <li key={i} className="rounded-lg border bg-card px-4 py-3 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-medium">{g.item}</p>
                  <span
                    className={cn('rounded-md px-2 py-0.5 text-xs whitespace-nowrap', IMPORTANCE_TONE[g.importance])}
                  >
                    {tx(`direct.match.importance.${g.importance}`)}
                  </span>
                </div>
                <p className="mt-1 text-muted-foreground">{g.why}</p>
                <p className="mt-1">
                  <span className="font-medium">{tx('direct.match.fix')}</span> {g.fix}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{tx('direct.match.noGaps')}</p>
        )}
      </div>

      {match.missingKeywords.length ? (
        <div className="flex flex-col gap-1.5">
          <h4 className="text-sm font-medium">{tx('direct.match.keywords')}</h4>
          <ul className="flex flex-wrap gap-1.5">
            {match.missingKeywords.map(k => (
              <li key={k} className="rounded-md border border-dashed px-2 py-0.5 text-sm text-muted-foreground">
                {k}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** Pick a resume, have the AI read it against this posting, and see what it is missing. */
export function ResumeMatchBlock({ jobId }: { jobId: string }) {
  const { data: settings } = useSettings();
  const { data: resumes } = useResumes();
  const { data: savedMatches } = useResumeMatches(jobId);
  const [picked, setPicked] = useState('');
  const aiOn = !!settings?.ai.enabled;
  const list = resumes ?? [];
  // open on the resume checked last, else the default one
  const lastChecked = savedMatches?.find(m => list.some(r => r.id === m.resumeId))?.resumeId;
  const resumeId = picked || lastChecked || list.find(r => r.isDefault)?.id || list[0]?.id || '';
  const result = useResumeMatch(jobId, resumeId);
  // this visit's answer, else the one saved on the server (a failed check keeps it)
  const shown = result.data ?? savedMatches?.find(m => m.resumeId === resumeId);

  return (
    <Block title={tx('direct.match.title')}>
      {!aiOn ? (
        <p className="text-sm text-muted-foreground">
          {tx('direct.match.aiOff')}{' '}
          <Link href="/settings?section=ai" className="font-medium text-foreground underline">
            {tx('direct.match.openSettings')}
          </Link>
        </p>
      ) : !list.length ? (
        <p className="text-sm text-muted-foreground">{tx('direct.match.noResume')}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <NativeSelect
              aria-label={tx('direct.match.resume')}
              className="w-64 max-w-full"
              value={resumeId}
              onChange={e => setPicked(e.target.value)}
            >
              {list.map(r => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </NativeSelect>
            <Button variant="outline" onClick={() => void result.refetch()} disabled={result.isFetching || !resumeId}>
              {result.isFetching
                ? tx('direct.match.checking')
                : shown
                  ? tx('direct.match.again')
                  : tx('direct.match.check')}
            </Button>
            {result.isFetching ? (
              <span className="text-sm text-muted-foreground">{tx('direct.match.slow')}</span>
            ) : null}
          </div>
          <ErrorNote error={result.error} />
          {shown ? <MatchResult match={shown} /> : null}
        </>
      )}
    </Block>
  );
}
