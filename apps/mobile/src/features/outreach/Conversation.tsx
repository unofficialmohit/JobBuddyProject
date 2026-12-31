import { useState, type ReactNode } from 'react';
import { Alert, Linking, StyleSheet, View } from 'react-native';
import { ArrowDownLeft, ArrowUpRight, Reply } from '@mobile/components/ui/icons';
import { toast } from '@mobile/lib/toast';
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
import { Button, ErrorNote, Fold, FoldArrow, StatusText, Text, Touchable } from '@mobile/components/ui';
import { useCancelEmail } from '@mobile/features/outreach/api';
import { ReplyForm, hasDraft } from '@mobile/features/outreach/ReplyForm';
import { SendNowBox } from '@mobile/features/outreach/SendNowBox';
import { stepName } from '@mobile/features/outreach/threads';
import { tx } from '@mobile/i18n';
import { dayTime } from '@mobile/lib/format';
import { radius, spacing, TOUCH, useTheme, type Colors } from '@mobile/theme';
import { SCROLL_DELAY } from '@mobile/theme/motion';

function eventNote(detail: Record<string, unknown>): string {
  return [detail.error, detail.reason, detail.subject].filter((v): v is string => typeof v === 'string').join(' · ');
}

/** One mail of the list: its first lines are always there, the rest shows when it is opened. */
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
  status?: ReactNode;
  time: string;
  preview: string;
  defaultOpen: boolean;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(defaultOpen);
  const Direction = received ? ArrowDownLeft : ArrowUpRight;
  return (
    <View>
      <Touchable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(o => !o)}
        sink={1}
        unstable_pressDelay={SCROLL_DELAY}
        pressedStyle={{ backgroundColor: colors.muted }}
        style={styles.mailHead}
      >
        <Direction size={18} color={received ? colors.stateReplied : colors.textDim} style={styles.icon} />
        <View style={styles.flex}>
          <View style={styles.mailLine}>
            <Text variant="smallMedium">
              {from}
              {note ? <Text variant="small" color="textDim">{` · ${note}`}</Text> : null}
            </Text>
            <View style={styles.mailState}>
              {status}
              {time ? (
                <Text variant="caption" color="textDim">
                  {time}
                </Text>
              ) : null}
            </View>
          </View>
          <Fold open={!open}>
            <Text variant="small" color="textDim" numberOfLines={1}>
              {preview.replace(/\s+/g, ' ')}
            </Text>
          </Fold>
        </View>
        <FoldArrow open={open} color={colors.textDim} />
      </Touchable>
      <Fold open={open}>
        <View style={styles.mailBody}>{children}</View>
      </Fold>
    </View>
  );
}

/** Text of a mail; its web addresses open in the browser. */
function MailText({ children, color = 'text' }: { children: string; color?: keyof Colors }) {
  return (
    <Text variant="small" color={color} selectable>
      {linkParts(children).map((part, i) =>
        part.url ? (
          <Text
            key={i}
            variant="small"
            color="primary"
            accessibilityRole="link"
            onPress={() => void Linking.openURL(part.text).catch(() => undefined)}
            style={styles.underline}
          >
            {part.text}
          </Text>
        ) : (
          part.text
        ),
      )}
    </Text>
  );
}

function SentEmail({ email, at, defaultOpen }: { email: EmailDetail; at: string | null; defaultOpen: boolean }) {
  const { colors } = useTheme();
  // when it went out is shown next to it; any other state is said in words
  const wentOut = email.status === 'sent' || email.status === 'replied';
  return (
    <Mail
      from={tx('conversation.you')}
      note={stepName(email.step)}
      status={wentOut ? null : <StatusText status={email.status} />}
      time={at ? dayTime(at) : email.scheduledAt ? tx('jobTools.scheduled', { when: dayTime(email.scheduledAt) }) : ''}
      preview={email.body}
      defaultOpen={defaultOpen}
    >
      <Text variant="smallMedium" selectable>
        {email.subject}
      </Text>
      <MailText>{email.body}</MailText>
      {email.attachmentName ? (
        <Text variant="caption" color="textDim">
          {tx('jobTools.attached', { name: email.attachmentName })}
        </Text>
      ) : null}
      {email.error ? (
        <Text variant="small" color="danger">
          {email.error}
        </Text>
      ) : null}
      {email.status === 'queued' ? <SendNowBox email={email} /> : null}
      {email.events.length ? (
        <View style={[styles.events, { borderTopColor: colors.border }]}>
          {email.events.map((ev, i) => (
            <View key={i} style={styles.event}>
              <Text variant="caption" color="textDim" style={styles.eventTime}>
                {dayTime(ev.at)}
              </Text>
              <Text variant="caption" style={styles.flex}>
                {tx(`thread.event.${ev.type satisfies EmailEventType}`)}
                {eventNote(ev.detail) ? (
                  <Text variant="caption" color="textDim">{` · ${eventNote(ev.detail)}`}</Text>
                ) : null}
              </Text>
            </View>
          ))}
        </View>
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
  const { colors } = useTheme();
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
      <View>
        <Text variant="smallMedium" selectable>
          {message.subject || tx('conversation.noSubject')}
        </Text>
        {received ? (
          <Text variant="caption" color="textDim" selectable>
            {message.address}
          </Text>
        ) : null}
      </View>
      {text ? (
        <MailText>{text}</MailText>
      ) : (
        <Text variant="small" color="textDim">
          {tx('conversation.noText')}
        </Text>
      )}
      {quoted ? (
        <>
          <Touchable
            accessibilityRole="button"
            accessibilityState={{ expanded: showQuoted }}
            onPress={() => setShowQuoted(v => !v)}
            hitSlop={12}
            style={styles.start}
          >
            <Text variant="smallMedium" color="textDim" style={styles.underline}>
              {tx(showQuoted ? 'conversation.hideQuoted' : 'conversation.showQuoted')}
            </Text>
          </Touchable>
          <Fold open={showQuoted}>
            <View style={[styles.quoted, { borderLeftColor: colors.border }]}>
              <MailText color="textDim">{quoted}</MailText>
            </View>
          </Fold>
        </>
      ) : null}
      {message.attachments.length ? (
        <Text variant="caption" color="textDim">
          {tx(received ? 'conversation.attachmentsIn' : 'jobTools.attached', { name: message.attachments.join(', ') })}
        </Text>
      ) : null}
      {!received || message.auto ? null : answering ? (
        <ReplyForm message={message} jobId={jobId} onClose={() => setAnswering(false)} />
      ) : (
        <Button
          icon={Reply}
          variant="outline"
          size="sm"
          label={tx('conversation.reply')}
          onPress={() => setAnswering(true)}
          style={styles.start}
        />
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
  const { colors } = useTheme();
  const cancel = useCancelEmail();
  const first = thread.emails[0];
  if (!first) return null;
  const entries = conversationEntries(thread);
  const opened = openLatest ? latestEntryId(entries) : null;
  const waiting = thread.emails.filter(e => e.status === 'queued');
  const target = waiting[0];
  const who = first.contact?.name ?? first.to;

  const confirm = () => {
    if (!target) return;
    const whole = target.step === 0;
    Alert.alert(tx(whole ? 'thread.cancelTitle' : 'thread.stopTitle'), tx('thread.cancelBody'), [
      { text: tx('thread.keep'), style: 'cancel' },
      {
        text: tx(whole ? 'thread.cancelEmail' : 'thread.stopFollowUps'),
        style: 'destructive',
        onPress: () => cancel.mutate(target.id, { onSuccess: () => toast.success(tx('thread.cancelled')) }),
      },
    ]);
  };

  return (
    <View style={styles.gap}>
      <Text variant="small" color="textDim">
        <Text variant="smallMedium">{tx('thread.toLine', { who })}</Text>
        {[first.contact?.role, who === first.to ? null : first.to, first.campaign ?? tx('jobTools.direct')]
          .filter(Boolean)
          .map(part => ` · ${part}`)
          .join('')}
      </Text>
      <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.card }]}>
        {entries.map((e, i) => (
          <View
            key={e.id}
            style={i ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border } : undefined}
          >
            {e.kind === 'email' ? (
              <SentEmail email={e.email} at={e.at} defaultOpen={e.id === opened} />
            ) : (
              <MessageMail message={e.message} jobId={jobId} defaultOpen={e.id === opened} />
            )}
          </View>
        ))}
      </View>
      {target ? (
        <View style={styles.gap}>
          <Text variant="caption" color="textDim">
            {tx(waiting.length === thread.emails.length ? 'thread.notSentYet' : 'thread.followUpsWaiting')}
          </Text>
          <Button
            label={tx(
              cancel.isPending
                ? 'thread.cancelling'
                : target.step === 0
                  ? 'thread.cancelEmail'
                  : 'thread.stopFollowUps',
            )}
            variant="danger"
            size="sm"
            busy={cancel.isPending}
            onPress={confirm}
            style={styles.start}
          />
        </View>
      ) : null}
      <ErrorNote error={cancel.error} />
    </View>
  );
}

/** Every email sent and received about one job, by the person it went to; the newest answer is unfolded. */
export function ConversationThreads({ conversation }: { conversation: Conversation }) {
  return (
    <View style={styles.threads}>
      {conversation.threads.map((t, i) => (
        <ThreadSection key={t.id} thread={t} jobId={conversation.job?.id ?? null} openLatest={i === 0} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  start: { alignSelf: 'flex-start' },
  gap: { gap: spacing.xs },
  threads: { gap: spacing.xl },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  mailHead: { flexDirection: 'row', gap: spacing.sm, minHeight: TOUCH, padding: spacing.sm },
  icon: { marginTop: 1 },
  mailLine: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: spacing.sm },
  mailState: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.sm },
  mailBody: { gap: spacing.sm, paddingHorizontal: spacing.md, paddingTop: spacing.xxs, paddingBottom: spacing.md },
  underline: { textDecorationLine: 'underline' },
  quoted: { borderLeftWidth: 2, paddingLeft: spacing.sm },
  events: { gap: spacing.xxs, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.sm },
  event: { flexDirection: 'row', gap: spacing.sm },
  eventTime: { width: 110 },
});
