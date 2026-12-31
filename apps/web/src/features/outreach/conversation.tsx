'use client';

import { ArrowDownLeft, ArrowUpRight, ChevronDown, Reply } from 'lucide-react';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { cn } from 'cn';
import {
  conversationEntries,
  latestEntryId,
  linkParts,
  splitReply,
  type Conversation,
  type ConversationThread,
  type EmailDetail,
  type EmailEventType,
  type MailMessage,
} from '@jobbuddy/shared';
import { ErrorNote, LoadError } from '@web/components/common/empty-state';
import { StatusText } from '@web/components/common/status';
import { Block } from '@web/components/common/workspace';
import { Button } from '@web/components/ui/button';
import { askFirst } from '@web/components/ui/confirm-modal';
import { Skeleton } from '@web/components/ui/skeleton';
import { useCancelEmail, useConversation } from '@web/features/outreach/api';
import { ReplyForm, hasDraft } from '@web/features/outreach/reply-form';
import { SendNow } from '@web/features/outreach/send-now';
import { stepName } from '@web/features/outreach/threads';
import { dayTime } from '@web/lib/format';
import { tx } from '@web/i18n';

const eventLabel = (type: EmailEventType) => tx(`outreach.event.${type}`);

function eventNote(detail: Record<string, unknown>): string {
  return [detail.error, detail.reason, detail.subject].filter((v): v is string => typeof v === 'string').join(' · ');
}

/** One mail of the list: its first line is always there, the rest shows when it is opened. */
function Mail({
  received = false,
  from,
  note,
  status,
  time,
  preview,
  defaultOpen,
  children,
}: {
  received?: boolean;
  from: string;
  note?: string;
  status?: React.ReactNode;
  time: string;
  preview: string;
  defaultOpen: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  const Direction = received ? ArrowDownLeft : ArrowUpRight;
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(o => !o)}
        className="flex w-full items-start gap-3 rounded-lg px-4 py-3 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Direction
          aria-hidden
          className={cn('mt-0.5 size-4 flex-none', received ? 'text-state-replied' : 'text-muted-foreground')}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="min-w-0">
              <span className="font-medium">{from}</span>
              {note ? <span className="text-muted-foreground"> · {note}</span> : null}
            </span>
            <span className="tabular flex items-baseline gap-3 text-muted-foreground">
              {status}
              {time}
            </span>
          </span>
          {open ? null : <span className="truncate text-muted-foreground">{preview}</span>}
        </span>
        <ChevronDown
          aria-hidden
          className={cn('mt-0.5 size-4 flex-none text-muted-foreground transition-transform', open && 'rotate-180')}
        />
      </button>
      {open ? (
        <div id={id} className="flex flex-col gap-3 px-4 pt-1 pb-4 sm:pl-11">
          {children}
        </div>
      ) : null}
    </li>
  );
}

function MailText({ children, className }: { children: string; className?: string }) {
  return (
    <p className={cn('leading-relaxed break-words whitespace-pre-wrap', className)}>
      {linkParts(children).map((part, i) =>
        part.url ? (
          <a key={i} href={part.text} target="_blank" rel="noreferrer" className="break-all text-primary underline">
            {part.text}
          </a>
        ) : (
          part.text
        ),
      )}
    </p>
  );
}

function SentEmail({ email, at, defaultOpen }: { email: EmailDetail; at: string | null; defaultOpen: boolean }) {
  // when it went out is shown next to it; any other state is said in words
  const wentOut = email.status === 'sent' || email.status === 'replied';
  return (
    <Mail
      from={tx('conversation.you')}
      note={stepName(email.step)}
      status={wentOut ? null : <StatusText status={email.status} />}
      time={at ? dayTime(at) : email.scheduledAt ? tx('outreach.dueAt', { when: dayTime(email.scheduledAt) }) : ''}
      preview={email.body}
      defaultOpen={defaultOpen}
    >
      <p className="font-medium">{email.subject}</p>
      <MailText>{email.body}</MailText>
      {email.attachmentName ? (
        <p className="text-muted-foreground">{tx('direct.history.attachment', { name: email.attachmentName })}</p>
      ) : null}
      {email.error ? <p className="text-destructive">{email.error}</p> : null}
      {email.status === 'queued' ? <SendNow id={email.id} scheduledAt={email.scheduledAt} /> : null}
      {email.events.length ? (
        <ol className="flex flex-col gap-1 border-t pt-3">
          {email.events.map((ev, i) => (
            <li key={i} className="flex flex-wrap gap-x-3">
              <span className="tabular w-32 flex-none text-muted-foreground">{dayTime(ev.at)}</span>
              <span className="min-w-0 break-words">
                {eventLabel(ev.type)}
                {eventNote(ev.detail) ? <span className="text-muted-foreground"> · {eventNote(ev.detail)}</span> : null}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </Mail>
  );
}

function MessageMail({
  message,
  jobId,
  defaultOpen,
}: {
  message: MailMessage;
  jobId: string | null;
  defaultOpen: boolean;
}) {
  const [showQuoted, setShowQuoted] = useState(false);
  const [answering, setAnswering] = useState(() => hasDraft(message.id));
  const received = message.direction === 'in';
  const { text, quoted } = received ? splitReply(message.body) : { text: message.body, quoted: '' };
  return (
    <Mail
      received={received}
      from={received ? (message.name ?? message.address) : tx('conversation.you')}
      note={message.auto ? tx('conversation.automatic') : received ? undefined : tx('conversation.yourReply')}
      time={dayTime(message.at)}
      preview={text || tx('conversation.noText')}
      defaultOpen={defaultOpen}
    >
      <div>
        <p className="font-medium">{message.subject || tx('conversation.noSubject')}</p>
        {received ? <p className="break-all text-muted-foreground">{message.address}</p> : null}
      </div>
      {text ? <MailText>{text}</MailText> : <p className="text-muted-foreground">{tx('conversation.noText')}</p>}
      {quoted ? (
        <>
          <button
            type="button"
            aria-expanded={showQuoted}
            onClick={() => setShowQuoted(v => !v)}
            className="self-start font-medium text-muted-foreground underline"
          >
            {tx(showQuoted ? 'conversation.hideQuoted' : 'conversation.showQuoted')}
          </button>
          {showQuoted ? <MailText className="border-l-2 pl-3 text-muted-foreground">{quoted}</MailText> : null}
        </>
      ) : null}
      {message.attachments.length ? (
        <p className="text-muted-foreground">
          {tx(received ? 'conversation.attachmentsIn' : 'direct.history.attachment', {
            name: message.attachments.join(', '),
          })}
        </p>
      ) : null}
      {!received || message.auto ? null : answering ? (
        <ReplyForm message={message} jobId={jobId} onClose={() => setAnswering(false)} />
      ) : (
        <Button variant="outline" className="self-start" onClick={() => setAnswering(true)}>
          <Reply /> {tx('conversation.reply')}
        </Button>
      )}
    </Mail>
  );
}

/** What went out to one person and what came back, and the follow-ups that can still be stopped. */
function ThreadSection({
  thread,
  jobId,
  openLatest,
}: {
  thread: ConversationThread;
  jobId: string | null;
  openLatest: boolean;
}) {
  const cancel = useCancelEmail();
  const first = thread.emails[0];
  if (!first) return null;
  const entries = conversationEntries(thread);
  const opened = openLatest ? latestEntryId(entries) : null;
  const waiting = thread.emails.filter(e => e.status === 'queued');
  const who = first.contact?.name ?? first.to;
  const next = waiting[0];
  const stop = next?.step === 0 ? tx('outreach.sheet.cancelEmail') : tx('outreach.sheet.stopFollowUps');
  const ask = () =>
    next &&
    askFirst({
      title: tx(next.step === 0 ? 'ask.cancelEmail.title' : 'ask.cancelEmail.stopTitle'),
      body: tx('ask.cancelEmail.body'),
      keep: tx('ask.cancelEmail.keep'),
      answers: [
        {
          label: stop,
          danger: true,
          onPress: () => cancel.mutate(next.id, { onSuccess: () => toast.success(tx('ask.cancelEmail.done')) }),
        },
      ],
    });
  return (
    <section className="flex flex-col gap-2 text-sm">
      <h3 className="min-w-0 break-words">
        <span className="font-medium">{tx('outreach.review.to', { who })}</span>
        <span className="text-muted-foreground">
          {[first.contact?.role, who === first.to ? null : first.to, first.campaign ?? tx('direct.history.direct')]
            .filter(Boolean)
            .map(part => ` · ${part}`)}
        </span>
      </h3>
      <ul className="divide-y rounded-lg border bg-card">
        {entries.map(e =>
          e.kind === 'email' ? (
            <SentEmail key={e.id} email={e.email} at={e.at} defaultOpen={e.id === opened} />
          ) : (
            <MessageMail key={e.id} message={e.message} jobId={jobId} defaultOpen={e.id === opened} />
          ),
        )}
      </ul>
      {next ? (
        <div className="flex flex-col gap-2 pt-1">
          <p className="text-muted-foreground">
            {waiting.length === thread.emails.length ? tx('outreach.sheet.notSent') : tx('outreach.sheet.stopWaiting')}
          </p>
          <Button variant="destructive" className="self-start" disabled={cancel.isPending} onClick={ask}>
            {cancel.isPending ? tx('outreach.sheet.cancelling') : stop}
          </Button>
        </div>
      ) : null}
      <ErrorNote error={cancel.error} />
    </section>
  );
}

/** Every email sent and received about one job, by the person it went to. `openLatest` unfolds the newest answer. */
export function ConversationThreads({
  conversation,
  openLatest = false,
}: {
  conversation: Conversation;
  openLatest?: boolean;
}) {
  return (
    <div className="flex flex-col gap-8">
      {conversation.threads.map((t, i) => (
        <ThreadSection key={t.id} thread={t} jobId={conversation.job?.id ?? null} openLatest={openLatest && i === 0} />
      ))}
    </div>
  );
}

/** The conversation as a part of the job's page. */
export function JobConversation({ jobId }: { jobId: string }) {
  const query = useConversation({ jobId });
  const { data, isPending, error } = query;
  return (
    <Block title={tx('direct.history.title')}>
      {isPending ? (
        <Skeleton className="h-16 w-full" />
      ) : data?.threads.length ? (
        <ConversationThreads conversation={data} />
      ) : data ? (
        <p className="text-sm text-muted-foreground">{tx('direct.history.empty')}</p>
      ) : null}
      {error ? <LoadError query={query} /> : null}
    </Block>
  );
}
