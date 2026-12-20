'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { ErrorNote } from '@web/components/common/empty-state';
import { Field } from '@web/components/common/field';
import { NativeSelect } from '@web/components/common/native-select';
import { Button } from '@web/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@web/components/ui/dialog';
import { Input } from '@web/components/ui/input';
import { Textarea } from '@web/components/ui/textarea';
import { useJobContacts } from '@web/features/jobs/api';
import { useComposeEmail, useJobEmailed, useSendDirect, useTemplates } from '@web/features/outreach/api';
import { SetupHint } from '@web/features/outreach/setup-hint';
import { useResumes } from '@web/features/resumes/api';
import { tx } from '@web/i18n';

const TYPED = 'typed';
const NONE = 'none';
const validAddress = (v: string) => z.email().safeParse(v.trim()).success;

/**
 * Write and send one email for a job right now, outside any campaign. Picking the recipient, resume or template
 * prefills the subject and message (editable); nothing is saved until Send.
 */
export function DirectEmailDialog({
  jobId,
  open,
  onOpenChange,
}: {
  jobId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data: contacts } = useJobContacts(jobId);
  const { data: emailed } = useJobEmailed(jobId);
  const emailedSet = new Set(emailed?.map(e => e.email) ?? []);
  const { data: resumes } = useResumes();
  const { data: templates } = useTemplates();
  const compose = useComposeEmail(jobId);
  const send = useSendDirect(jobId);
  const [contactPick, setContactPick] = useState('');
  const [typed, setTyped] = useState('');
  const [resumePick, setResumePick] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [aiFallback, setAiFallback] = useState(false);
  const latest = useRef(0);

  const found = contacts ?? [];
  const initials = templates?.filter(t => t.kind === 'initial') ?? [];
  const resumeList = resumes ?? [];
  const contactChoice = contactPick || found[0]?.id || TYPED;
  const typing = contactChoice === TYPED;
  const contact = typing ? undefined : found.find(c => c.id === contactChoice);
  const to = typing ? typed.trim() : (contact?.email ?? '');
  const ready = typing ? validAddress(typed) : !!contact;
  const resumeChoice = resumePick || resumeList.find(r => r.isDefault)?.id || resumeList[0]?.id || NONE;
  const resumeId = resumeChoice === NONE ? null : resumeChoice;
  const template = templateId || initials[0]?.id || '';

  // Prefill whenever who / resume / template change. A typed address waits until it is a valid one.
  const contactId = contact?.id;
  const { mutate: runCompose, reset: resetCompose } = compose;
  useEffect(() => {
    if (!open || !ready || !resumes || !templates) return;
    const id = ++latest.current;
    const timer = setTimeout(() => {
      runCompose(
        {
          ...(contactId ? { contactId } : { to }),
          ...(resumeId ? { resumeId } : {}),
          ...(template ? { templateId: template } : {}),
        },
        {
          onSuccess: email => {
            if (id !== latest.current) return;
            setSubject(email.subject);
            setBody(email.body);
            setWarnings(email.warnings);
            setAiFallback(email.aiFallback);
          },
        },
      );
    }, 400);
    return () => clearTimeout(timer);
  }, [open, ready, contactId, to, resumeId, template, resumes, templates, runCompose]);

  const close = (next: boolean) => {
    if (!next) {
      latest.current++;
      resetCompose();
      send.reset();
      setContactPick('');
      setTyped('');
      setResumePick('');
      setTemplateId('');
      setSubject('');
      setBody('');
      setWarnings([]);
      setAiFallback(false);
    }
    onOpenChange(next);
  };

  const submit = () =>
    send.mutate(
      { to, ...(contactId ? { contactId } : {}), subject, body, resumeId },
      {
        onSuccess: () => {
          toast.success(tx('direct.compose.sent', { to }));
          close(false);
        },
      },
    );

  const writing = compose.isPending;
  const canSend = ready && !writing && !!subject.trim() && !!body.trim() && !send.isPending;

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{tx('direct.compose.title')}</DialogTitle>
          <DialogDescription>{tx('direct.compose.description')}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tx('direct.compose.to')} htmlFor="direct-to">
            <NativeSelect id="direct-to" value={contactChoice} onChange={e => setContactPick(e.target.value)}>
              {found.map(c => (
                <option key={c.id} value={c.id}>
                  {[c.email, c.name, emailedSet.has(c.email) ? tx('direct.compose.alreadyEmailed') : null]
                    .filter(Boolean)
                    .join(' · ')}
                </option>
              ))}
              <option value={TYPED}>{tx('direct.compose.typeAddress')}</option>
            </NativeSelect>
          </Field>
          {typing ? (
            <Field label={tx('direct.compose.address')} htmlFor="direct-address">
              <Input
                id="direct-address"
                type="email"
                autoComplete="off"
                placeholder={tx('placeholders.email')}
                value={typed}
                onChange={e => setTyped(e.target.value)}
              />
            </Field>
          ) : null}
          <Field label={tx('direct.compose.resume')} htmlFor="direct-resume">
            <NativeSelect id="direct-resume" value={resumeChoice} onChange={e => setResumePick(e.target.value)}>
              {resumeList.map(r => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
              <option value={NONE}>{tx('direct.compose.noAttachment')}</option>
            </NativeSelect>
          </Field>
          <Field label={tx('direct.compose.template')} htmlFor="direct-template">
            <NativeSelect id="direct-template" value={template} onChange={e => setTemplateId(e.target.value)}>
              {initials.map(t => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>

        {!ready ? (
          <p className="text-sm text-muted-foreground">{tx('direct.compose.needTo')}</p>
        ) : (
          <div className="flex flex-col gap-4" aria-busy={writing}>
            {writing ? <p className="text-sm text-muted-foreground">{tx('direct.compose.writing')}</p> : null}
            <ErrorNote error={compose.error} />
            <Field label={tx('direct.compose.subject')} htmlFor="direct-subject">
              <Input id="direct-subject" value={subject} onChange={e => setSubject(e.target.value)} />
            </Field>
            <Field label={tx('direct.compose.body')} htmlFor="direct-body">
              <Textarea id="direct-body" rows={10} value={body} onChange={e => setBody(e.target.value)} />
            </Field>
            {aiFallback ? <p className="text-xs text-muted-foreground">{tx('direct.compose.aiFallback')}</p> : null}
          </div>
        )}

        {warnings.length ? (
          <div
            role="status"
            className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200"
          >
            <p className="font-medium">{tx('direct.compose.warnings')}</p>
            <ul className="mt-1 list-disc pl-5">
              {warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <SetupHint error={send.error} />

        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)}>
            {tx('common.cancel')}
          </Button>
          <Button onClick={submit} disabled={!canSend}>
            {send.isPending ? tx('direct.compose.sending') : tx('direct.compose.send')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
