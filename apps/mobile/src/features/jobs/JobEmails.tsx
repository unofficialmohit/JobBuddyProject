import { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { toast } from 'sonner-native';
import type { EmailView } from '@jobbuddy/shared';
import { Button, ErrorNote, IconButton, Skeleton, StatusText, Text } from '@mobile/components/ui';
import { useJobEmails } from '@mobile/features/jobs/api';
import { useSendNow } from '@mobile/features/outreach/api';
import { tx } from '@mobile/i18n';
import { dayTime } from '@mobile/lib/format';
import { radius, spacing, useTheme } from '@mobile/theme';

/** When it went out, or when it will, or when it was drafted. */
function whenLine(e: EmailView): string {
  if (e.sentAt) return tx('jobTools.sentAt', { when: dayTime(e.sentAt) });
  if (e.status === 'queued' && e.scheduledAt) return tx('jobTools.scheduled', { when: dayTime(e.scheduledAt) });
  return tx('jobTools.created', { when: dayTime(e.createdAt) });
}

/** A queued email: it goes out by itself at its time, or now if the user is in a hurry. */
export function SendNowBox({ email }: { email: Pick<EmailView, 'id' | 'scheduledAt'> }) {
  const sendNow = useSendNow();
  const confirm = () =>
    Alert.alert(tx('jobTools.sendNowTitle'), tx('jobTools.sendNowBody'), [
      { text: tx('common.cancel'), style: 'cancel' },
      {
        text: tx('jobTools.sendNowBtn'),
        onPress: () => sendNow.mutate(email.id, { onSuccess: () => toast.success(tx('jobTools.sent')) }),
      },
    ]);
  return (
    <View style={styles.gap}>
      <Button
        label={sendNow.isPending ? tx('jobTools.sending') : tx('jobTools.sendNowBtn')}
        size="sm"
        busy={sendNow.isPending}
        onPress={confirm}
      />
      {email.scheduledAt ? (
        <Text variant="caption" color="textDim">
          {tx('jobTools.sendNowNote', { when: dayTime(email.scheduledAt) })}
        </Text>
      ) : null}
      <ErrorNote error={sendNow.error} />
    </View>
  );
}

function Row({ email }: { email: EmailView }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const who = email.contact?.name
    ? `${email.contact.name}${email.contact.role ? ` · ${email.contact.role}` : ''} <${email.to}>`
    : email.to;
  return (
    <View style={[styles.card, { borderColor: colors.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? tx('jobTools.hideBody') : tx('jobTools.showBody')}
        onPress={() => setOpen(v => !v)}
        style={styles.gap}
      >
        <View style={styles.head}>
          <Text variant="bodyMedium" numberOfLines={1} style={styles.flex}>
            {who}
          </Text>
          <StatusText status={email.status} />
        </View>
        <Text variant="small" numberOfLines={open ? undefined : 1}>
          {email.subject}
        </Text>
        <Text variant="caption" color="textDim">
          {[
            email.campaign ?? tx('jobTools.direct'),
            email.step > 0 ? tx('jobTools.followUp', { n: email.step }) : null,
            whenLine(email),
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {email.attachmentName ? (
          <Text variant="caption" color="textDim">
            {tx('jobTools.attached', { name: email.attachmentName })}
          </Text>
        ) : null}
        {email.error && (email.status === 'failed' || email.status === 'cancelled' || email.status === 'bounced') ? (
          <Text variant="caption" color="danger">
            {email.error}
          </Text>
        ) : null}
        {open ? (
          <Text variant="small" color="textDim" style={styles.body}>
            {email.body}
          </Text>
        ) : null}
      </Pressable>
      {email.status === 'queued' ? <SendNowBox email={email} /> : null}
    </View>
  );
}

/** Every email sent (or waiting) for this job, from campaigns and direct. */
function JobEmailsList({ jobId }: { jobId: string }) {
  const { data, isPending, error } = useJobEmails(jobId);
  if (isPending) return <Skeleton height={64} />;
  if (error) return <ErrorNote error={error} />;
  if (!data.length)
    return (
      <Text variant="small" color="textDim">
        {tx('jobTools.historyEmpty')}
      </Text>
    );
  return (
    <View style={styles.gap}>
      {data.map(e => (
        <Row key={e.id} email={e} />
      ))}
    </View>
  );
}

/** The job's email history in a sheet, opened from the history button in the job page's top bar. */
export function JobEmailsModal({ jobId, open, onClose }: { jobId: string; open: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={[styles.sheet, { backgroundColor: colors.background, paddingTop: insets.top + spacing.xs }]}>
        <View style={styles.sheetHead}>
          <Text variant="subheading" style={styles.flex} accessibilityRole="header">
            {tx('jobTools.historyTitle')}
          </Text>
          <IconButton icon={X} label={tx('common.close')} onPress={onClose} />
        </View>
        <ScrollView contentContainerStyle={[styles.sheetBody, { paddingBottom: insets.bottom + spacing.xl }]}>
          {open ? <JobEmailsList jobId={jobId} /> : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: spacing.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: spacing.sm, gap: spacing.sm },
  body: { marginTop: spacing.xs },
  sheet: { flex: 1 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md },
  sheetBody: { paddingHorizontal: spacing.md, paddingTop: spacing.sm },
});
