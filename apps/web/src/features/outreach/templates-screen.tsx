'use client';

import { Plus } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { cn } from 'cn';
import {
  OPT_OUT_LINE,
  TEMPLATE_VARIABLES,
  unknownVariables,
  type TemplateKind,
  type TemplateVariable,
  type TemplateView,
} from '@jobbuddy/shared';
import { EmptyState, ErrorNote } from '@web/components/common/empty-state';
import { Field } from '@web/components/common/field';
import { Workspace } from '@web/components/common/workspace';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@web/components/ui/alert-dialog';
import { Button } from '@web/components/ui/button';
import { Input } from '@web/components/ui/input';
import { Skeleton } from '@web/components/ui/skeleton';
import { Textarea } from '@web/components/ui/textarea';
import { useDeleteTemplate, useSaveTemplate, useTemplates } from '@web/features/outreach/api';
import { fieldErrors } from '@web/lib/api';

const KIND_LABEL: Record<TemplateKind, string> = { initial: 'First email', follow_up: 'Follow-up' };

/** Made-up values, so the preview reads like a real email. Labelled as samples on screen. */
const SAMPLE: Record<TemplateVariable, string> = {
  firstName: 'Priya',
  company: 'Acme',
  role: 'React Native Engineer',
  opener:
    'I have shipped two React Native apps to the Play Store and moved one to the New Architecture, which matches what your team is hiring for.',
  mySkills: 'React Native, TypeScript and Redux',
  matchReasons: 'title matches, 6 of 8 skills, remote',
  resumeLine: 'My resume is attached.',
  resumeLink: 'https://example.com/resume.pdf',
  myName: 'Your name',
  signature: 'Your name\n+91 98xxx xxxxx\nlinkedin.com/in/you',
};

/** The text with each variable replaced by its sample value. */
function preview(text: string): string {
  return text.replace(/\{\{\s*([a-zA-Z]+)\s*\}\}/g, (_, name: string) =>
    name in SAMPLE ? SAMPLE[name as TemplateVariable] : `{{${name}}}`,
  );
}

type Draft = { id?: string; name: string; kind: TemplateKind; subject: string; body: string };
const blank = (kind: TemplateKind): Draft => ({ name: '', kind, subject: '', body: 'Hi {{firstName}},\n\n' });

function Editor({
  initial,
  onSaved,
  onDeleted,
}: {
  initial: Draft;
  onSaved: (t: TemplateView) => void;
  onDeleted: () => void;
}) {
  const save = useSaveTemplate();
  const remove = useDeleteTemplate();
  const [draft, setDraft] = useState(initial);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const errors = fieldErrors(save.error);
  const unknown = useMemo(() => unknownVariables(`${draft.subject}\n${draft.body}`), [draft.subject, draft.body]);
  const dirty =
    draft.name !== initial.name ||
    draft.kind !== initial.kind ||
    draft.subject !== initial.subject ||
    draft.body !== initial.body;

  const insert = (name: TemplateVariable) => {
    const el = bodyRef.current;
    const token = `{{${name}}}`;
    if (!el) return setDraft(d => ({ ...d, body: d.body + token }));
    const { selectionStart: a, selectionEnd: b } = el;
    const body = draft.body.slice(0, a) + token + draft.body.slice(b);
    setDraft(d => ({ ...d, body }));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + token.length, a + token.length);
    });
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    save.mutate(
      { id: draft.id, input: { name: draft.name, kind: draft.kind, subject: draft.subject, body: draft.body } },
      {
        onSuccess: t => {
          toast.success('Template saved');
          onSaved(t);
        },
      },
    );
  };

  return (
    <div className="grid items-start gap-8 xl:grid-cols-2">
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
          <Field label="Name" htmlFor="tpl-name" error={errors.name}>
            <Input
              id="tpl-name"
              className="h-9"
              value={draft.name}
              onChange={e => setDraft(d => ({ ...d, name: e.target.value }))}
            />
          </Field>
          <Field label="Used for" htmlFor="tpl-kind">
            <div id="tpl-kind" role="radiogroup" className="flex rounded-lg border bg-card p-0.5">
              {(['initial', 'follow_up'] as const).map(k => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={draft.kind === k}
                  onClick={() => setDraft(d => ({ ...d, kind: k }))}
                  className="flex-1 rounded-md px-2 py-1 text-sm text-muted-foreground aria-checked:bg-primary aria-checked:text-primary-foreground"
                >
                  {KIND_LABEL[k]}
                </button>
              ))}
            </div>
          </Field>
        </div>
        {draft.kind === 'initial' ? (
          <Field label="Subject" htmlFor="tpl-subject" error={errors.subject}>
            <Input
              id="tpl-subject"
              className="h-9"
              value={draft.subject}
              onChange={e => setDraft(d => ({ ...d, subject: e.target.value }))}
            />
          </Field>
        ) : (
          <p className="text-sm text-muted-foreground">
            Follow-ups reply in the same thread, as “Re:” and the first email’s subject.
          </p>
        )}
        <Field
          label="Message"
          htmlFor="tpl-body"
          error={errors.body ?? (unknown.length ? `Unknown: ${unknown.map(v => `{{${v}}}`).join(', ')}` : undefined)}
        >
          <Textarea
            ref={bodyRef}
            id="tpl-body"
            rows={14}
            className="min-h-72 leading-relaxed"
            value={draft.body}
            onChange={e => setDraft(d => ({ ...d, body: e.target.value }))}
          />
        </Field>
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Insert</p>
          <ul className="flex flex-wrap gap-1.5">
            {(Object.keys(TEMPLATE_VARIABLES) as TemplateVariable[]).map(v => (
              <li key={v}>
                <button
                  type="button"
                  title={TEMPLATE_VARIABLES[v]}
                  onClick={() => insert(v)}
                  className="rounded-md border bg-card px-2 py-0.5 font-mono text-[0.8rem] hover:border-primary"
                >
                  {`{{${v}}}`}
                </button>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">Hover a variable to see what it becomes.</p>
        </div>

        <ErrorNote error={Object.keys(errors).length ? null : (save.error ?? remove.error)} />
        <div className="flex flex-wrap items-center gap-2 border-t pt-4">
          {draft.id ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button type="button" variant="ghost">
                  Delete
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete “{draft.name}”?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Drafts already written stay as they are. A template a campaign uses can’t be deleted.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep it</AlertDialogCancel>
                  <AlertDialogAction
                    variant="destructive"
                    onClick={() =>
                      remove.mutate(draft.id!, {
                        onSuccess: () => {
                          toast.success('Template deleted');
                          onDeleted();
                        },
                      })
                    }
                  >
                    Delete
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : null}
          <Button type="submit" className="ml-auto" disabled={save.isPending || !dirty || !!unknown.length}>
            {save.isPending ? 'Saving…' : draft.id ? 'Save template' : 'Create template'}
          </Button>
        </div>
      </form>

      <section aria-label="Preview" className="sticky top-6 flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">Preview with sample values</p>
        <div className="rounded-lg border bg-card p-5 text-sm leading-relaxed">
          {draft.kind === 'initial' ? (
            <p className="mb-4 font-medium">{preview(draft.subject) || 'No subject yet'}</p>
          ) : (
            <p className="mb-4 font-medium text-muted-foreground">Re: (first email’s subject)</p>
          )}
          <p className="whitespace-pre-line">{preview(draft.body)}</p>
          <p className="mt-4 text-muted-foreground">{OPT_OUT_LINE}</p>
        </div>
      </section>
    </div>
  );
}

export function TemplatesScreen() {
  const { data: templates, isPending, error } = useTemplates();
  const [selected, setSelected] = useState<string | null>(null); // a template id, or new-initial / new-follow_up;
  const current = templates?.find(t => t.id === selected) ?? (selected?.startsWith('new-') ? null : templates?.[0]);
  const editing: Draft | null = selected?.startsWith('new-')
    ? blank(selected === 'new-follow_up' ? 'follow_up' : 'initial')
    : current
      ? { id: current.id, name: current.name, kind: current.kind, subject: current.subject, body: current.body }
      : null;

  return (
    <Workspace
      title="Templates"
      description="Campaigns write each email from these. The opener is written per job; everything else comes from here."
      tools={
        <Button onClick={() => setSelected('new-initial')}>
          <Plus /> New template
        </Button>
      }
    >
      {isPending ? (
        <Skeleton className="h-96" />
      ) : error ? (
        <ErrorNote error={error} />
      ) : (
        <div className="grid items-start gap-8 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <nav aria-label="Templates" className="flex flex-col gap-5">
            {(['initial', 'follow_up'] as const).map(kind => (
              <div key={kind}>
                <p className="mb-1.5 px-2 text-sm text-muted-foreground">{KIND_LABEL[kind]}s</p>
                <ul className="flex flex-col gap-0.5">
                  {templates
                    ?.filter(t => t.kind === kind)
                    .map(t => (
                      <li key={t.id}>
                        <button
                          type="button"
                          onClick={() => setSelected(t.id)}
                          aria-current={editing?.id === t.id ? 'true' : undefined}
                          className={cn(
                            'w-full truncate rounded-md px-2 py-1.5 text-left text-sm',
                            editing?.id === t.id ? 'bg-accent font-medium' : 'hover:bg-muted',
                          )}
                        >
                          {t.name}
                        </button>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </nav>
          {editing ? (
            <Editor
              key={editing.id ?? selected ?? 'new'}
              initial={editing}
              onSaved={t => setSelected(t.id)}
              onDeleted={() => setSelected(null)}
            />
          ) : (
            <EmptyState
              title="No templates"
              action={<Button onClick={() => setSelected('new-initial')}>New template</Button>}
            />
          )}
        </div>
      )}
    </Workspace>
  );
}
