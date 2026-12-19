'use client';

import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import type { EmailView } from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import { Button } from '@web/components/ui/button';
import { Input } from '@web/components/ui/input';
import { Textarea } from '@web/components/ui/textarea';
import { useEditEmail, useRewriteEmail } from '@web/features/outreach/api';
import { tx } from '@web/i18n';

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
          {tx('outreach.editor.subject')}
        </label>
        <Input
          placeholder={tx('placeholders.subject')}
          id={`subject-${email.id}`}
          value={subject}
          onChange={e => setSubject(e.target.value)}
          className="h-9"
          disabled={isFollowUp}
        />
        {isFollowUp ? <p className="text-sm text-muted-foreground">{tx('outreach.editor.followUpSubject')}</p> : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`body-${email.id}`} className="text-sm font-medium">
          {tx('outreach.editor.message')}
        </label>
        <Textarea
          placeholder={tx('placeholders.message')}
          id={`body-${email.id}`}
          value={body}
          onChange={e => setBody(e.target.value)}
          rows={12}
          className="min-h-64 font-[inherit] leading-relaxed"
        />
        <p className="text-sm text-muted-foreground">{tx('outreach.editor.plainText')}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={save} disabled={!dirty || edit.isPending}>
          {edit.isPending ? tx('outreach.editor.saving') : tx('outreach.editor.save')}
        </Button>
        {dirty ? (
          <Button
            variant="ghost"
            onClick={() => {
              setSubject(email.subject);
              setBody(email.body);
            }}
          >
            {tx('outreach.editor.undo')}
          </Button>
        ) : (
          <span className="text-sm text-muted-foreground" role="status">
            {edit.isSuccess ? tx('outreach.editor.saved') : tx('outreach.editor.noChanges')}
          </span>
        )}
        {canRewrite && !isFollowUp ? (
          <Button
            variant="ghost"
            className="ml-auto"
            disabled={rewrite.isPending || dirty}
            title={dirty ? tx('outreach.editor.saveFirst') : undefined}
            onClick={() =>
              rewrite.mutate(email.id, {
                onSuccess: e => {
                  setSubject(e.subject);
                  setBody(e.body);
                },
              })
            }
          >
            <Sparkles /> {rewrite.isPending ? tx('outreach.editor.writing') : tx('outreach.editor.rewrite')}
          </Button>
        ) : null}
      </div>
      <ErrorNote error={edit.error ?? rewrite.error} />
    </div>
  );
}
