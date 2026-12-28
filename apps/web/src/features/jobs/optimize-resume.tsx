'use client';

import { Copy, Sparkles } from 'lucide-react';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import type { JobResume } from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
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
import { Textarea } from '@web/components/ui/textarea';
import { ResumeFileLinks, ResumeNotesList } from '@web/features/jobs/job-resume';
import { useJobResume, type useOptimizeResume, type useResumePrompt } from '@web/features/resumes/api';
import { UploadJobResume } from '@web/features/resumes/upload-job-resume';
import { tx } from '@web/i18n';

function MadeResume({ own }: { own: NonNullable<JobResume['own']> }) {
  return (
    <div role="status" className="flex flex-col gap-3 rounded-lg border border-primary/40 bg-card px-4 py-3 text-sm">
      <div>
        <p className="font-medium">{tx('jobResume.ready')}</p>
        <p className="text-muted-foreground">{tx('jobResume.readyHelp')}</p>
      </div>
      <p className="break-words">{own.fileName}</p>
      <div className="flex flex-wrap gap-2">
        <ResumeFileLinks id={own.id} fileName={own.fileName} />
      </div>
      {own.notes ? <ResumeNotesList notes={own.notes} /> : null}
    </div>
  );
}

/** A prompt to paste into another AI, and the way back: uploading the PDF it made. */
function OtherAiPrompt({ jobId, prompt, reason }: { jobId: string; prompt: string; reason?: string }) {
  const id = useId();
  const copy = () =>
    navigator.clipboard.writeText(prompt).then(
      () => toast.success(tx('jobResume.copied')),
      () => toast.error(tx('jobResume.copyFailed')),
    );
  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3 text-sm">
      {reason ? (
        <div role="alert">
          <p className="font-medium">{tx('jobResume.notMade')}</p>
          <p className="text-muted-foreground">{reason}</p>
        </div>
      ) : null}
      <label htmlFor={id} className="font-medium">
        {tx('jobResume.promptTitle')}
      </label>
      <p className="max-w-[65ch] text-muted-foreground">{tx('jobResume.promptHelp')}</p>
      <Textarea
        id={id}
        readOnly
        rows={8}
        value={prompt}
        onFocus={e => e.target.select()}
        className="max-h-64 font-mono text-xs"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => void copy()}>
          <Copy /> {tx('jobResume.copy')}
        </Button>
        <UploadJobResume jobId={jobId} />
      </div>
    </div>
  );
}

/**
 * Has the AI write the picked resume anew for this job, or gives a prompt to do that with another AI: when the
 * user's AI cannot make it, when they ask for it, or when no AI is set up.
 */
export function OptimizeResume({
  jobId,
  resumeId,
  aiOn,
  optimize,
  ask,
}: {
  jobId: string;
  resumeId: string;
  aiOn: boolean;
  /** held by the parent: the new resume changes what is picked there, and the outcome has to stay on screen */
  optimize: ReturnType<typeof useOptimizeResume>;
  ask: ReturnType<typeof useResumePrompt>;
}) {
  const { data: job } = useJobResume(jobId);
  const [confirming, setConfirming] = useState(false);
  const busy = optimize.isPending || ask.isPending;

  const run = () => {
    setConfirming(false);
    ask.reset();
    optimize.mutate(resumeId);
  };
  const getPrompt = () => {
    optimize.reset();
    ask.mutate(resumeId);
  };
  const result = optimize.data;
  // only while this job still uses it: another one may have been picked or uploaded since
  const made = result?.made && result.resume.own?.id === job?.chosenId ? result.resume.own : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {aiOn ? (
          <Button onClick={() => (job?.own ? setConfirming(true) : run())} disabled={busy}>
            <Sparkles /> {optimize.isPending ? tx('jobResume.optimizing') : tx('jobResume.optimize')}
          </Button>
        ) : null}
        <Button variant={aiOn ? 'ghost' : 'outline'} onClick={getPrompt} disabled={busy}>
          {ask.isPending ? tx('jobResume.promptWriting') : tx('jobResume.promptButton')}
        </Button>
      </div>
      <p className="max-w-[65ch] text-sm text-muted-foreground" aria-live="polite">
        {optimize.isPending ? tx('jobResume.slow') : aiOn ? tx('jobResume.optimizeHelp') : tx('jobResume.promptOnly')}
      </p>
      <ErrorNote error={optimize.error ?? ask.error} />
      {made ? <MadeResume own={made} /> : null}
      {result && !result.made ? <OtherAiPrompt jobId={jobId} prompt={result.prompt} reason={result.reason} /> : null}
      {ask.data ? <OtherAiPrompt jobId={jobId} prompt={ask.data} /> : null}

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tx('jobResume.replaceTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {tx('jobResume.replaceBody', { name: job?.own?.fileName ?? '' })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tx('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={run}>{tx('jobResume.replace')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
