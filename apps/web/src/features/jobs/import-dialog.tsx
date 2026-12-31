'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { ErrorNote } from '@web/components/common/empty-state';
import { Field } from '@web/components/common/field';
import { Button } from '@web/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@web/components/ui/dialog';
import { Input } from '@web/components/ui/input';
import { Textarea } from '@web/components/ui/textarea';
import { useImportJob } from '@web/features/jobs/api';
import { fieldErrors } from '@web/lib/api';
import { tx } from '@web/i18n';

/** Add one job: a link to the posting, or its text when the page can't be read. */
export function ImportJobDialog() {
  const router = useRouter();
  const importJob = useImportJob();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [company, setCompany] = useState('');
  const [title, setTitle] = useState('');
  const errors = fieldErrors(importJob.error);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    importJob.mutate(
      {
        ...(url.trim() ? { url: url.trim() } : {}),
        ...(text.trim() ? { text: text.trim() } : {}),
        ...(company.trim() ? { company: company.trim() } : {}),
        ...(title.trim() ? { title: title.trim() } : {}),
      },
      {
        onSuccess: job => {
          toast.success(tx('jobs.import.added', { title: job.title, company: job.company, score: job.match.score }));
          setOpen(false);
          setUrl('');
          setText('');
          setCompany('');
          setTitle('');
          router.push(`/jobs?job=${job.id}&bucket=all`);
        },
      },
    );
  };

  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        setOpen(next);
        if (!next) importJob.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">{tx('jobs.import.add')}</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{tx('jobs.import.add')}</DialogTitle>
            <DialogDescription>{tx('jobs.import.help')}</DialogDescription>
          </DialogHeader>
          <Field label={tx('jobs.import.link')} htmlFor="import-url" error={errors.url}>
            <Input
              id="import-url"
              type="url"
              inputMode="url"
              placeholder={tx('placeholders.jobUrl')}
              className="h-9"
              value={url}
              onChange={e => setUrl(e.target.value)}
              autoFocus
            />
          </Field>
          <Field label={tx('jobs.import.text')} htmlFor="import-text" optional error={errors.text}>
            <Textarea
              placeholder={tx('placeholders.jobText')}
              id="import-text"
              rows={6}
              value={text}
              onChange={e => setText(e.target.value)}
            />
          </Field>
          {text.trim() && !url.trim() ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={tx('jobs.import.company')} htmlFor="import-company" optional>
                <Input
                  placeholder={tx('placeholders.company')}
                  id="import-company"
                  className="h-9"
                  value={company}
                  onChange={e => setCompany(e.target.value)}
                />
              </Field>
              <Field label={tx('jobs.import.jobTitle')} htmlFor="import-title" optional>
                <Input
                  placeholder={tx('placeholders.jobTitle')}
                  id="import-title"
                  className="h-9"
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                />
              </Field>
            </div>
          ) : null}
          <DialogFooter>
            <ErrorNote error={Object.keys(errors).length ? null : importJob.error} />
            <Button type="submit" disabled={importJob.isPending || (!url.trim() && !text.trim())}>
              {importJob.isPending ? tx('jobs.import.reading') : tx('jobs.import.submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
