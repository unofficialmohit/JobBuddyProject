'use client';

import { FileText } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import type { ResumeData } from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import { Field } from '@web/components/common/field';
import { Input } from '@web/components/ui/input';
import { useParseResume, useResume, useUploadResume } from '@web/features/account/api';
import { FormActions } from '@web/features/settings/forms/form-actions';
import { day } from '@web/lib/format';
import { pdfText, toBase64 } from '@web/lib/pdf-text';
import { tx } from '@web/i18n';

const MAX_BYTES = 2 * 1024 * 1024;
type Stage = 'idle' | 'reading' | 'uploading' | 'parsing';
const stageLabel = (stage: Stage) => (stage === 'idle' ? '' : tx(`settings.resume.stage.${stage}`));

export function ResumeForm({
  onDone,
  submitLabel = tx('settings.resume.upload'),
}: {
  /** after upload; `parsed` holds profile suggestions read from the resume (when it had text) */
  onDone?: (parsed: ResumeData | null) => void;
  submitLabel?: string;
}) {
  const { data: resume } = useResume();
  const upload = useUploadResume();
  const parse = useParseResume();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [link, setLink] = useState('');
  const [stage, setStage] = useState<Stage>('idle');
  const [error, setError] = useState<string | null>(null);

  const pick = (f: File | undefined) => {
    setError(null);
    if (!f) return setFile(null);
    if (f.type !== 'application/pdf' && !f.name.toLowerCase().endsWith('.pdf'))
      return setError(tx('settings.resume.notPdf'));
    if (f.size > MAX_BYTES) return setError(tx('settings.resume.tooBig'));
    setFile(f);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      if (resume) return onDone?.(null);
      return setError(tx('settings.resume.choose'));
    }
    setError(null);
    try {
      setStage('reading');
      const bytes = await file.arrayBuffer();
      const text = await pdfText(bytes).catch(() => '');
      setStage('uploading');
      await upload.mutateAsync({
        fileName: file.name,
        contentBase64: toBase64(bytes),
        ...(link.trim() ? { publicLink: link.trim() } : {}),
        ...(text ? { text } : {}),
      });
      let parsed: ResumeData | null = null;
      if (text) {
        setStage('parsing');
        parsed = (await parse.mutateAsync().catch(() => null))?.data ?? null;
      }
      toast.success(tx('settings.resume.saved'));
      setFile(null);
      if (fileRef.current) fileRef.current.value = '';
      onDone?.(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : tx('settings.resume.uploadFailed'));
    } finally {
      setStage('idle');
    }
  };

  const busy = stage !== 'idle';

  return (
    <form onSubmit={e => void submit(e)} className="flex flex-col gap-5" noValidate>
      {resume ? (
        <div className="flex items-center gap-3 rounded-lg border bg-card px-4 py-3">
          <FileText className="size-5 text-muted-foreground" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{resume.fileName}</p>
            <p className="text-sm text-muted-foreground">
              {tx('settings.resume.fileInfo', {
                size: (resume.sizeBytes / 1024).toFixed(0),
                date: day(resume.createdAt),
              })}
              {resume.hasText ? '' : ` · ${tx('settings.resume.noText')}`}
              {resume.publicLink ? ` · ${tx('settings.resume.hasLink')}` : ''}
            </p>
          </div>
        </div>
      ) : null}

      <Field
        label={resume ? tx('settings.resume.replace') : tx('settings.resume.label')}
        htmlFor="resume-file"
        hint={tx('settings.resume.hint')}
      >
        <Input
          ref={fileRef}
          id="resume-file"
          type="file"
          accept="application/pdf,.pdf"
          className="h-10 py-1.5"
          onChange={e => pick(e.target.files?.[0])}
        />
      </Field>
      <Field
        label={tx('settings.resume.linkLabel')}
        htmlFor="resume-link"
        optional
        hint={tx('settings.resume.linkHint', { resumeLink: '{{resumeLink}}' })}
      >
        <Input
          id="resume-link"
          type="url"
          inputMode="url"
          placeholder={tx('placeholders.resumeUrl')}
          value={link}
          onChange={e => setLink(e.target.value)}
          className="h-9"
        />
      </Field>

      {busy ? (
        <p role="status" className="text-sm text-muted-foreground">
          {stageLabel(stage)}
        </p>
      ) : null}
      <ErrorNote error={error ? new Error(error) : null} />

      <FormActions
        busy={busy}
        // with a saved resume and no new file, onboarding can move on; settings has nothing to save
        disabled={!file && !(resume && onDone)}
        label={file || !resume ? submitLabel : tx('settings.continue')}
        busyLabel={stageLabel(stage)}
      />
    </form>
  );
}
