'use client';

import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import { OPT_OUT_LINE, type EmailView } from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import { Button } from '@web/components/ui/button';
import { Input } from '@web/components/ui/input';
import { Textarea } from '@web/components/ui/textarea';
import { useEditEmail, useRewriteEmail } from '@web/features/outreach/api';

/** One draft: edit on the left of the fold, the email as it will be sent below. */
export function DraftEditor({ email, canRewrite }: { email: EmailView; canRewrite: boolean }) {
  const edit = useEditEmail();
  const rewrite = useRewriteEmail();
  const [subject, setSubject] = useState(email.subject);
  const [body, setBody] = useState(email.body);
  const dirty = subject !== email.subject || body !== email.body;
  const isFollowUp = email.step > 0;

  const save = () =>
    edit.mutate({
      id: email.id,
      update: { ...(subject !== email.subject ? { subject } : {}), ...(body !== email.body ? { body } : {}) },
    });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`subject-${email.id}`} className="text-sm font-medium">
          Subject
        </label>
        <Input
          id={`subject-${email.id}`}
          value={subject}
          onChange={e => setSubject(e.target.value)}
          className="h-9"
          disabled={isFollowUp}
        />
        {isFollowUp ? (
          <p className="text-sm text-muted-foreground">
            Follow-ups reply in the same thread, so they keep this subject.
          </p>
        ) : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`body-${email.id}`} className="text-sm font-medium">
          Message
        </label>
        <Textarea
          id={`body-${email.id}`}
          value={body}
          onChange={e => setBody(e.target.value)}
          rows={12}
          className="min-h-64 font-[inherit] leading-relaxed"
        />
        <p className="text-sm text-muted-foreground">
          Sent as plain text. This line is added at the end: “{OPT_OUT_LINE}”
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={save} disabled={!dirty || edit.isPending}>
          {edit.isPending ? 'Saving…' : 'Save changes'}
        </Button>
        {dirty ? (
          <Button
            variant="ghost"
            onClick={() => {
              setSubject(email.subject);
              setBody(email.body);
            }}
          >
            Undo changes
          </Button>
        ) : (
          <span className="text-sm text-muted-foreground" role="status">
            {edit.isSuccess ? 'Saved' : 'No unsaved changes'}
          </span>
        )}
        {canRewrite && !isFollowUp ? (
          <Button
            variant="ghost"
            className="ml-auto"
            disabled={rewrite.isPending || dirty}
            title={dirty ? 'Save or undo your changes first' : undefined}
            onClick={() =>
              rewrite.mutate(email.id, {
                onSuccess: e => {
                  setSubject(e.subject);
                  setBody(e.body);
                },
              })
            }
          >
            <Sparkles /> {rewrite.isPending ? 'Writing…' : 'Write the opener again'}
          </Button>
        ) : null}
      </div>
      <ErrorNote error={edit.error ?? rewrite.error} />
    </div>
  );
}
