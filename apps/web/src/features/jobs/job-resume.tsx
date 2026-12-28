'use client';

import { FileText } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import type { JobResume, ResumeNotes } from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import { NativeSelect } from '@web/components/common/native-select';
import { Block } from '@web/components/common/workspace';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@web/components/ui/alert-dialog';
import { Button } from '@web/components/ui/button';
import { Skeleton } from '@web/components/ui/skeleton';
import { useJobResume, useJobResumeList, usePickJobResume, useRemoveJobResume } from '@web/features/resumes/api';
import { UploadJobResume } from '@web/features/resumes/upload-job-resume';
import { day } from '@web/lib/format';
import { tx } from '@web/i18n';

const fileUrl = (resumeId: string) => `/api/v1/resumes/${resumeId}/file`;

/** Opens a resume, or saves it under its own name. */
export function ResumeFileLinks({ id, fileName }: { id: string; fileName: string }) {
  return (
    <>
      <Button variant="outline" size="sm" asChild>
        <a href={fileUrl(id)} target="_blank" rel="noreferrer">
          {tx('resumes.preview')}
        </a>
      </Button>
      <Button variant="outline" size="sm" asChild>
        <a href={fileUrl(id)} download={fileName}>
          {tx('jobResume.download')}
        </a>
      </Button>
    </>
  );
}

/** What the AI says about the resume it wrote: what it changed, what to check, what the job asks for beyond it. */
export function ResumeNotesList({ notes }: { notes: ResumeNotes }) {
  const groups = [
    { key: 'check', title: tx('jobResume.check'), items: notes.check, warn: true },
    { key: 'changes', title: tx('jobResume.changes'), items: notes.changes, warn: false },
    { key: 'missing', title: tx('jobResume.missing'), items: notes.missing, warn: false },
  ].filter(g => g.items.length);
  return (
    <div className="flex flex-col gap-3 text-sm">
      {groups.map(g => (
        <div
          key={g.key}
          className={
            g.warn
              ? 'rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-amber-900 dark:text-amber-200'
              : undefined
          }
        >
          <h4 className="font-medium">{g.title}</h4>
          <ul className={g.warn ? 'mt-1 list-disc pl-5' : 'mt-1 list-disc pl-5 text-muted-foreground'}>
            {g.items.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function OwnResume({ jobId, own }: { jobId: string; own: NonNullable<JobResume['own']> }) {
  const remove = useRemoveJobResume(jobId);
  const [confirming, setConfirming] = useState(false);
  const { notes } = own;
  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3">
      <div className="flex items-center gap-3">
        <FileText className="size-5 flex-none text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{own.fileName}</p>
          <p className="text-sm text-muted-foreground">
            {tx('jobResume.onlyHere')} ·{' '}
            {tx('settings.resume.fileInfo', { size: (own.sizeBytes / 1024).toFixed(0), date: day(own.createdAt) })}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 sm:pl-8">
        <ResumeFileLinks id={own.id} fileName={own.fileName} />
        <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setConfirming(true)}>
          {tx('resumes.delete')}
        </Button>
      </div>
      {notes && notes.changes.length + notes.check.length + notes.missing.length ? (
        <details className="text-sm sm:pl-8">
          <summary className="w-fit cursor-pointer font-medium underline">{tx('jobResume.notes')}</summary>
          <div className="pt-3">
            <ResumeNotesList notes={notes} />
          </div>
        </details>
      ) : null}

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tx('jobResume.removeTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{tx('jobResume.removeBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <ErrorNote error={remove.error} />
          <AlertDialogFooter>
            <AlertDialogCancel>{tx('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              disabled={remove.isPending}
              onClick={e => {
                e.preventDefault();
                remove.mutate(undefined, { onSuccess: () => toast.success(tx('resumes.deleted')) });
              }}
            >
              {tx('resumes.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Which resume goes with this job's emails: one of the user's, or one made for this job alone. */
export function JobResumeBlock({ jobId }: { jobId: string }) {
  const { data: job, error } = useJobResume(jobId);
  const { options, usual, ready } = useJobResumeList(jobId);
  const pick = usePickJobResume(jobId);
  return (
    <Block title={tx('jobResume.title')}>
      <p className="max-w-[65ch] text-sm text-muted-foreground">{tx('jobResume.help')}</p>
      {!ready ? (
        <Skeleton className="h-9 w-72 max-w-full" />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {options.length ? (
            <NativeSelect
              aria-label={tx('jobResume.title')}
              className="w-72 max-w-full"
              value={job?.chosenId ?? ''}
              disabled={!job || pick.isPending}
              onChange={e => pick.mutate(e.target.value || null)}
            >
              <option value="">{usual ? tx('jobResume.usual', { name: usual.name }) : tx('jobResume.none')}</option>
              {options.map(o => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </NativeSelect>
          ) : (
            <p className="basis-full text-sm text-muted-foreground">
              {tx('jobResume.noneYet')}{' '}
              <Link href="/settings?section=resume" className="font-medium text-foreground underline">
                {tx('jobResume.openResumes')}
              </Link>
            </p>
          )}
          <UploadJobResume jobId={jobId} />
        </div>
      )}
      <ErrorNote error={error ?? pick.error} />
      {job?.own ? <OwnResume jobId={jobId} own={job.own} /> : null}
    </Block>
  );
}
