'use client';

import { Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { ErrorNote } from '@web/components/common/empty-state';
import { Button } from '@web/components/ui/button';
import { useJobResume, useUploadJobResume } from '@web/features/resumes/api';
import { readResumeFile, resumeFileProblem } from '@web/features/resumes/file';
import { tx } from '@web/i18n';

/** Picks a PDF and saves it as the resume of one job, in place of the one it may have. */
export function UploadJobResume({ jobId }: { jobId: string }) {
  const { data: job } = useJobResume(jobId);
  const upload = useUploadJobResume(jobId);
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);

  const pick = async (file: File | undefined) => {
    if (input.current) input.current.value = ''; // the same file can be picked again
    if (!file) return;
    const problem = resumeFileProblem(file);
    setError(problem ? new Error(problem) : null);
    if (problem) return;
    setBusy(true);
    try {
      await upload.mutateAsync(await readResumeFile(file));
      toast.success(tx('jobResume.saved'));
    } catch (err) {
      setError(err instanceof Error ? err : new Error(tx('settings.resume.uploadFailed')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={e => void pick(e.target.files?.[0])}
      />
      <Button variant="outline" disabled={busy} onClick={() => input.current?.click()}>
        <Upload /> {tx(busy ? 'jobResume.uploading' : job?.own ? 'jobResume.uploadOther' : 'jobResume.upload')}
      </Button>
      <ErrorNote error={error} className="basis-full" />
    </>
  );
}
