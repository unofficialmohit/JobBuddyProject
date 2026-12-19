'use client';

import { ExternalLink, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { cn } from 'cn';
import { PASTED_JOB_URL, skillLabel, type JobDetail as Job, type MatchReason } from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import { BUCKET_LABEL, FitScore } from '@web/components/common/status';
import { Block } from '@web/components/common/workspace';
import { Button } from '@web/components/ui/button';
import { Skeleton } from '@web/components/ui/skeleton';
import { useSettings } from '@web/features/account/api';
import { useAiScore, useJob, useJobAction } from '@web/features/jobs/api';
import { JobContacts } from '@web/features/jobs/job-contacts';
import { SOURCE_NAME } from '@web/features/jobs/labels';
import { DraftDialog } from '@web/features/outreach/draft-dialog';
import { WORK_MODE_LABEL, ago, salary } from '@web/lib/format';

const FACTOR_LABEL: Record<MatchReason['factor'], string> = {
  title: 'Title',
  skills: 'Skills',
  experience: 'Experience',
  location: 'Location',
  salary: 'Pay',
  freshness: 'Freshness',
  penalty: 'Penalty',
};

const DECISION = { apply: 'Apply', consider: 'Consider', skip: 'Skip' };

function Reasons({ reasons }: { reasons: MatchReason[] }) {
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">How the score adds up</caption>
      <tbody>
        {reasons.map((r, i) => (
          <tr key={i} className="border-b last:border-0">
            <th scope="row" className="w-28 py-2 pr-3 text-left align-baseline font-medium">
              {FACTOR_LABEL[r.factor]}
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
      title="AI fit"
      action={
        aiOn ? (
          <Button variant="outline" size="sm" onClick={() => score.mutate(job.id)} disabled={score.isPending}>
            <Sparkles /> {score.isPending ? 'Scoring…' : ai ? 'Score again' : 'Score with AI'}
          </Button>
        ) : null
      }
    >
      {ai ? (
        <p className="text-sm">
          <span className="tabular font-semibold">{ai.score.toFixed(1)}</span>
          <span className="text-muted-foreground"> / 5 · </span>
          <span className="font-medium">{DECISION[ai.decision]}</span>
          <span className="mt-1 block max-w-[65ch] text-muted-foreground">{ai.reason}</span>
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          {aiOn
            ? 'A second opinion from your AI provider: role fit, proof in your resume, pay and red flags, scored 1 to 5.'
            : 'Turn on an AI provider in Settings to get a 1–5 fit score with a reason.'}
        </p>
      )}
      <ErrorNote error={score.error} />
    </Block>
  );
}

export function JobDetailView({ id, className }: { id: string; className?: string }) {
  const { data: job, isPending, error } = useJob(id);
  const act = useJobAction();
  const [draftOpen, setDraftOpen] = useState(false);
  const [contactId, setContactId] = useState<string | undefined>();
  const [showFull, setShowFull] = useState(false);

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
    job.workMode ? WORK_MODE_LABEL[job.workMode] : null,
    salary(job.salary),
    job.postedAt ? `posted ${ago(job.postedAt)}` : null,
  ].filter(Boolean);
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
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() => {
              setContactId(undefined);
              setDraftOpen(true);
            }}
          >
            Draft an email
          </Button>
          {match.status === 'new' ? (
            <>
              <Button
                variant="outline"
                onClick={() => act.mutate({ id: job.id, action: 'shortlist' })}
                disabled={act.isPending}
              >
                Shortlist
              </Button>
              <Button
                variant="ghost"
                onClick={() => act.mutate({ id: job.id, action: 'dismiss' })}
                disabled={act.isPending}
              >
                Dismiss
              </Button>
            </>
          ) : (
            <Button
              variant="outline"
              onClick={() => act.mutate({ id: job.id, action: 'undo' })}
              disabled={act.isPending}
            >
              {match.status === 'shortlisted' ? 'Remove from shortlist' : 'Restore'}
            </Button>
          )}
          {job.url === PASTED_JOB_URL ? null : (
            <Button variant="link" asChild>
              <a href={job.url} target="_blank" rel="noreferrer">
                Posting on {SOURCE_NAME[job.source]} <ExternalLink />
              </a>
            </Button>
          )}
        </div>
        <ErrorNote error={act.error} />
      </header>

      <Block
        title={
          <span className="flex items-baseline gap-2">
            Match <FitScore score={match.score} bucket={match.bucket} className="text-lg" />
            <span className="text-sm font-normal text-muted-foreground">
              of 100, {BUCKET_LABEL[match.bucket].toLowerCase()}
            </span>
          </span>
        }
      >
        <Reasons reasons={match.reasons} />
        <div className="flex flex-col gap-3">
          <SkillList label="Your skills it asks for" skills={match.matchedSkills} tone="match" />
          <SkillList label="Asked for, not in your profile" skills={match.missingSkills} tone="missing" />
        </div>
      </Block>

      <AiFitBlock job={job} />

      <JobContacts
        jobId={job.id}
        onDraftTo={id => {
          setContactId(id);
          setDraftOpen(true);
        }}
      />

      {description ? (
        <Block title="The posting">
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
              {showFull ? 'Show less' : 'Show the whole posting'}
            </Button>
          ) : null}
        </Block>
      ) : null}

      <DraftDialog
        open={draftOpen}
        onOpenChange={setDraftOpen}
        jobs={[{ id: job.id, title: job.title, company: job.company }]}
        contactId={contactId}
      />
    </article>
  );
}
