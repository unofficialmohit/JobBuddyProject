'use client';

import { ExternalLink, Mail, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from 'cn';
import { PASTED_JOB_URL, skillLabel, type JobDetail as Job, type MatchReason } from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import { FitScore, bucketLabel } from '@web/components/common/status';
import { Block } from '@web/components/common/workspace';
import { Button } from '@web/components/ui/button';
import { Skeleton } from '@web/components/ui/skeleton';
import { useProfile, useSettings } from '@web/features/account/api';
import { useAiScore, useJob, useJobAction, useJobDetails } from '@web/features/jobs/api';
import { BlockCompany, BlockedNote } from '@web/features/jobs/block-company';
import { JobContacts } from '@web/features/jobs/job-contacts';
import { JobResumeBlock } from '@web/features/jobs/job-resume';
import { ResumeMatchBlock } from '@web/features/jobs/resume-match';
import { sourceName } from '@web/features/jobs/labels';
import { JobConversation } from '@web/features/outreach/conversation';
import { DirectEmailDialog } from '@web/features/outreach/direct-email-dialog';
import { JobCampaignAction } from '@web/features/outreach/job-campaign-action';
import { ago, postedOn, salary, workModeLabel } from '@web/lib/format';
import { tx } from '@web/i18n';

const factorLabel = (factor: MatchReason['factor']) => tx(`jobs.detail.factor.${factor}`);

const decisionLabel = (decision: 'apply' | 'consider' | 'skip') => tx(`jobs.detail.decision.${decision}`);

function Reasons({ reasons }: { reasons: MatchReason[] }) {
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">{tx('jobs.detail.scoreCaption')}</caption>
      <tbody>
        {reasons.map((r, i) => (
          <tr key={i} className="border-b last:border-0">
            <th scope="row" className="w-28 py-2 pr-3 text-left align-baseline font-medium">
              {factorLabel(r.factor)}
            </th>
            <td className="py-2 pr-3 align-baseline text-muted-foreground">{r.text}</td>
            <td
              className={cn(
                'tabular py-2 text-right align-baseline whitespace-nowrap',
                r.points < 0 ? 'text-destructive' : 'text-foreground',
              )}
            >
              {r.points > 0 ? '+' : ''}
              {r.points}
              {r.max ? <span className="text-muted-foreground"> / {r.max}</span> : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function SkillList({ label, skills, tone }: { label: string; skills: string[]; tone: 'match' | 'missing' }) {
  if (!skills.length) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <ul className="flex flex-wrap gap-1.5">
        {skills.map(s => (
          <li
            key={s}
            className={cn(
              'rounded-md px-2 py-0.5 text-sm',
              tone === 'match' ? 'bg-accent text-accent-foreground' : 'border border-dashed text-muted-foreground',
            )}
          >
            {skillLabel(s)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function AiFitBlock({ job }: { job: Job }) {
  const { data: settings } = useSettings();
  const score = useAiScore();
  const ai = job.match.ai;
  const aiOn = !!settings?.ai.enabled;
  return (
    <Block
      title={tx('jobs.detail.aiFit')}
      action={
        aiOn ? (
          <Button variant="outline" size="sm" onClick={() => score.mutate(job.id)} disabled={score.isPending}>
            <Sparkles />{' '}
            {score.isPending
              ? tx('jobs.detail.scoring')
              : ai
                ? tx('jobs.detail.scoreAgain')
                : tx('jobs.detail.scoreWithAi')}
          </Button>
        ) : null
      }
    >
      {ai ? (
        <p className="text-sm">
          <span className="tabular font-semibold">{ai.score.toFixed(1)}</span>
          <span className="text-muted-foreground"> / 5 · </span>
          <span className="font-medium">{decisionLabel(ai.decision)}</span>
          <span className="mt-1 block max-w-[65ch] text-muted-foreground">{ai.reason}</span>
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">{aiOn ? tx('jobs.detail.aiOn') : tx('jobs.detail.aiOff')}</p>
      )}
      <ErrorNote error={score.error} />
    </Block>
  );
}

export function JobDetailView({ id, className }: { id: string; className?: string }) {
  const { data: job, isPending, error } = useJob(id);
  const act = useJobAction();
  const [showFull, setShowFull] = useState(false);
  const [composing, setComposing] = useState(false);
  const { data: profile } = useProfile();
  const details = useJobDetails();
  const tried = useRef<string | null>(null);
  const canRead = !!job && /^https?:\/\//.test(job.url) && job.url !== PASTED_JOB_URL;
  const empty = !!job && !job.description.trim();
  // a listing that came without its text: read the posting page once when it is opened
  useEffect(() => {
    if (!empty || !canRead || tried.current === id) return;
    tried.current = id;
    details.mutate(id);
  }, [empty, canRead, id, details]);

  if (isPending) {
    return (
      <div className={cn('flex flex-col gap-4', className)} aria-busy>
        <Skeleton className="h-7 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }
  if (!job) return <ErrorNote error={error} className={className} />;

  const { match } = job;
  const facts = [
    job.location,
    job.workMode ? workModeLabel(job.workMode) : null,
    salary(job.salary),
    job.postedAt ? tx('jobs.detail.posted', { when: `${postedOn(job.postedAt)} · ${ago(job.postedAt)}` }) : null,
  ].filter(Boolean);
  // a salary in another currency than the user's: their range is not applied to it
  const jobCurrency = job.salary?.currency?.toUpperCase();
  const otherCurrency =
    jobCurrency && profile && jobCurrency !== profile.salaryCurrency
      ? tx('direct.otherCurrency', { job: jobCurrency, mine: profile.salaryCurrency })
      : null;
  const description = job.description.trim();
  const long = description.length > 1800;

  return (
    <article className={cn('flex flex-col gap-8', className)} aria-labelledby={`job-${job.id}`}>
      <header className="flex flex-col gap-3">
        <div>
          <h2 id={`job-${job.id}`} className="text-xl leading-snug font-semibold tracking-[-0.01em]">
            {job.title}
          </h2>
          <p className="mt-0.5 text-muted-foreground">
            {job.company}
            {facts.length ? ` · ${facts.join(' · ')}` : ''}
          </p>
          {otherCurrency ? <p className="mt-1 text-sm text-muted-foreground">{otherCurrency}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <JobCampaignAction jobId={job.id} company={job.company} />
          <Button variant="outline" onClick={() => setComposing(true)}>
            <Mail /> {tx('direct.compose.button')}
          </Button>
          <DirectEmailDialog jobId={job.id} open={composing} onOpenChange={setComposing} />
          {match.status === 'new' ? (
            <>
              <Button
                variant="outline"
                onClick={() => act.mutate({ id: job.id, action: 'shortlist' })}
                disabled={act.isPending}
              >
                {tx('jobs.detail.shortlist')}
              </Button>
              <Button
                variant="ghost"
                onClick={() => act.mutate({ id: job.id, action: 'dismiss' })}
                disabled={act.isPending}
              >
                {tx('jobs.detail.dismiss')}
              </Button>
            </>
          ) : (
            <Button
              variant="outline"
              onClick={() => act.mutate({ id: job.id, action: 'undo' })}
              disabled={act.isPending}
            >
              {match.status === 'shortlisted' ? tx('jobs.detail.unshortlist') : tx('jobs.detail.restore')}
            </Button>
          )}
          {job.url === PASTED_JOB_URL ? null : (
            <Button variant="link" asChild>
              <a href={job.url} target="_blank" rel="noreferrer">
                {tx('jobs.detail.postingOn', { source: sourceName(job.source) })} <ExternalLink />
              </a>
            </Button>
          )}
          {job.companyBlocked ? null : <BlockCompany job={job} />}
        </div>
        <ErrorNote error={act.error} />
        {job.companyBlocked ? <BlockedNote job={job} /> : null}
      </header>

      <Block
        title={
          <span className="flex items-baseline gap-2">
            {tx('jobs.detail.match')} <FitScore score={match.score} bucket={match.bucket} className="text-lg" />
            <span className="text-sm font-normal text-muted-foreground">
              {tx('jobs.detail.of100', { bucket: bucketLabel(match.bucket).toLowerCase() })}
            </span>
          </span>
        }
      >
        <Reasons reasons={match.reasons} />
        <div className="flex flex-col gap-3">
          <SkillList label={tx('jobs.detail.yourSkills')} skills={match.matchedSkills} tone="match" />
          <SkillList label={tx('jobs.detail.missing')} skills={match.missingSkills} tone="missing" />
        </div>
      </Block>

      <AiFitBlock job={job} />

      <JobResumeBlock jobId={job.id} />

      <ResumeMatchBlock jobId={job.id} />

      <JobContacts jobId={job.id} company={job.company} />

      {description ? (
        <Block title={tx('jobs.detail.posting')}>
          <div
            className={cn(
              'relative max-w-[70ch] text-sm leading-relaxed whitespace-pre-line text-foreground/90',
              long && !showFull && 'max-h-[28rem] overflow-hidden',
            )}
          >
            {description}
            {long && !showFull ? (
              <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-background" aria-hidden />
            ) : null}
          </div>
          {long ? (
            <Button variant="link" className="self-start p-0" onClick={() => setShowFull(v => !v)}>
              {showFull ? tx('jobs.detail.showLess') : tx('jobs.detail.showAll')}
            </Button>
          ) : null}
        </Block>
      ) : canRead ? (
        <Block title={tx('jobs.detail.posting')}>
          {details.isPending ? (
            <p className="text-sm text-muted-foreground">{tx('direct.loadingDetails')}</p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {tx(details.isSuccess ? 'direct.noDetails' : 'direct.detailsMissing')}
              </p>
              <ErrorNote error={details.error} />
              <Button variant="outline" size="sm" className="self-start" onClick={() => details.mutate(job.id)}>
                {tx('direct.loadDetails')}
              </Button>
            </>
          )}
        </Block>
      ) : null}

      <JobConversation jobId={job.id} />
    </article>
  );
}
