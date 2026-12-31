'use client';

import { FileText, Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { ResumeView } from '@jobbuddy/shared';
import { EmptyState, ErrorNote, LoadError } from '@web/components/common/empty-state';
import { Field } from '@web/components/common/field';
import { Button } from '@web/components/ui/button';
import { askFirst } from '@web/components/ui/confirm-modal';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@web/components/ui/dialog';
import { Input } from '@web/components/ui/input';
import { Skeleton } from '@web/components/ui/skeleton';
import {
  useAddResume,
  useDeleteResume,
  useRenameResume,
  useResumes,
  useSetDefaultResume,
} from '@web/features/resumes/api';
import { readResumeFile, resumeFileProblem } from '@web/features/resumes/file';
import { day } from '@web/lib/format';
import { tx } from '@web/i18n';

function ResumeRow({ resume }: { resume: ResumeView }) {
  const remove = useDeleteResume();
  const rename = useRenameResume();
  const makeDefault = useSetDefaultResume();
  const [name, setName] = useState<string | null>(null); // non-null while renaming

  const ask = () =>
    askFirst({
      title: tx('resumes.deleteTitle', { name: resume.name }),
      body: tx('resumes.deleteBody'),
      answers: [
        {
          label: tx('resumes.delete'),
          danger: true,
          onPress: () => remove.mutate(resume.id, { onSuccess: () => toast.success(tx('resumes.deleted')) }),
        },
      ],
    });
  const saveName = () => {
    if (name === null) return;
    const next = name.trim();
    if (!next || next === resume.name) return setName(null);
    rename.mutate(
      { id: resume.id, name: next },
      {
        onSuccess: () => {
          toast.success(tx('resumes.renamed'));
          setName(null);
        },
      },
    );
  };

  return (
    <li className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3">
      <div className="flex items-center gap-3">
        <FileText className="size-5 flex-none text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1">
          {name === null ? (
            <p className="flex items-center gap-2 text-sm font-medium">
              <span className="truncate">{resume.name}</span>
              {resume.isDefault ? (
                <span className="flex-none rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                  {tx('resumes.defaultBadge')}
                </span>
              ) : null}
            </p>
          ) : (
            <form
              className="flex items-center gap-2"
              onSubmit={e => {
                e.preventDefault();
                saveName();
              }}
            >
              <Input
                autoFocus
                aria-label={tx('resumes.nameLabel')}
                placeholder={tx('resumes.namePlaceholder')}
                className="h-8"
                maxLength={60}
                value={name}
                onChange={e => setName(e.target.value)}
              />
              <Button type="submit" size="sm" disabled={rename.isPending || !name.trim()}>
                {tx('common.save')}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setName(null)}>
                {tx('common.cancel')}
              </Button>
            </form>
          )}
          <p className="truncate text-sm text-muted-foreground">
            {resume.fileName} ·{' '}
            {tx('settings.resume.fileInfo', {
              size: (resume.sizeBytes / 1024).toFixed(0),
              date: day(resume.createdAt),
            })}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 pl-8">
        <Button variant="outline" size="sm" asChild>
          <a href={`/api/v1/resumes/${resume.id}/file`} target="_blank" rel="noreferrer">
            {tx('resumes.preview')}
          </a>
        </Button>
        <Button variant="outline" size="sm" onClick={() => setName(resume.name)}>
          {tx('resumes.rename')}
        </Button>
        {resume.isDefault ? null : (
          <Button
            variant="outline"
            size="sm"
            disabled={makeDefault.isPending}
            onClick={() =>
              makeDefault.mutate(resume.id, {
                onSuccess: () => toast.success(tx('resumes.defaultSet', { name: resume.name })),
              })
            }
          >
            {tx('resumes.makeDefault')}
          </Button>
        )}
        <Button variant="ghost" size="sm" className="text-destructive" disabled={remove.isPending} onClick={ask}>
          {tx('resumes.delete')}
        </Button>
      </div>
      <ErrorNote error={rename.error ?? makeDefault.error ?? remove.error} />
    </li>
  );
}

function AddResume({ onAdded }: { onAdded: () => void }) {
  const add = useAddResume();
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [link, setLink] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pick = (f: File | undefined) => {
    const problem = f ? resumeFileProblem(f) : null;
    setError(problem);
    if (!problem) setFile(f ?? null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return setError(tx('settings.resume.choose'));
    setError(null);
    setBusy(true);
    try {
      await add.mutateAsync({
        ...(await readResumeFile(file)),
        ...(name.trim() ? { name: name.trim() } : {}),
        ...(link.trim() ? { publicLink: link.trim() } : {}),
      });
      toast.success(tx('resumes.added'));
      onAdded();
    } catch (err) {
      setError(err instanceof Error ? err.message : tx('settings.resume.uploadFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={e => void submit(e)} className="flex flex-col gap-4" noValidate>
      <Field label={tx('resumes.nameLabel')} htmlFor="resume-name" optional hint={tx('resumes.nameHint')}>
        <Input
          id="resume-name"
          className="h-9"
          maxLength={60}
          placeholder={tx('resumes.namePlaceholder')}
          value={name}
          onChange={e => setName(e.target.value)}
        />
      </Field>
      <Field label={tx('settings.resume.label')} htmlFor="resume-new-file" hint={tx('settings.resume.hint')}>
        <Input
          id="resume-new-file"
          type="file"
          accept="application/pdf,.pdf"
          className="h-10 py-1.5"
          onChange={e => pick(e.target.files?.[0])}
        />
      </Field>
      <Field
        label={tx('settings.resume.linkLabel')}
        htmlFor="resume-new-link"
        optional
        hint={tx('settings.resume.linkHint', { resumeLink: '{{resumeLink}}' })}
      >
        <Input
          id="resume-new-link"
          type="url"
          inputMode="url"
          className="h-9"
          placeholder={tx('placeholders.resumeUrl')}
          value={link}
          onChange={e => setLink(e.target.value)}
        />
      </Field>
      <DialogFooter>
        <ErrorNote error={error ? new Error(error) : null} />
        <Button type="submit" disabled={busy || !file}>
          {busy ? tx('resumes.adding') : tx('resumes.add')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** The resumes tab in settings: every resume, which one is the default, and adding another in a dialog. */
export function ResumesManager() {
  const query = useResumes();
  const { data: resumes, isPending, error } = query;
  const [adding, setAdding] = useState(false);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-72">
          <h2 className="text-base font-semibold">{tx('resumes.title')}</h2>
          <p className="text-sm text-muted-foreground">{tx('resumes.intro')}</p>
        </div>
        <Button onClick={() => setAdding(true)}>
          <Plus />
          {tx('resumes.add')}
        </Button>
      </div>
      {isPending ? (
        <Skeleton className="h-24" />
      ) : resumes?.length ? (
        <ul className="flex flex-col gap-3">
          {resumes.map(r => (
            <ResumeRow key={r.id} resume={r} />
          ))}
        </ul>
      ) : error ? (
        <LoadError query={query} />
      ) : (
        <EmptyState title={tx('resumes.empty')} />
      )}

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="sm:max-w-lg" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{tx('resumes.addTitle')}</DialogTitle>
          </DialogHeader>
          <AddResume onAdded={() => setAdding(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
