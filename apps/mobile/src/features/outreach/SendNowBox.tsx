import { StyleSheet, View } from 'react-native';
import { toast } from '@mobile/lib/toast';
import type { EmailView } from '@jobbuddy/shared';
import { askFirst, Button, ErrorNote, Text } from '@mobile/components/ui';
import { useSendNow } from '@mobile/features/outreach/api';
import { tx } from '@mobile/i18n';
import { dayTime } from '@mobile/lib/format';
import { spacing } from '@mobile/theme';

/**
 * A queued email: it goes out by itself at its time, or now if the user is in a hurry. A follow-up gets its time
 * once the email before it is sent; until then there is only a note.
 */
export function SendNowBox({ email }: { email: Pick<EmailView, 'id' | 'scheduledAt'> }) {
  const sendNow = useSendNow();
  const confirm = () =>
    askFirst({
      title: tx('jobTools.sendNowTitle'),
      body: tx('jobTools.sendNowBody'),
      answers: [
        {
          label: tx('jobTools.sendNowBtn'),
          onPress: () => sendNow.mutate(email.id, { onSuccess: () => toast.success(tx('jobTools.sent')) }),
        },
      ],
    });
  if (!email.scheduledAt)
    return (
      <Text variant="caption" color="textDim">
        {tx('jobTools.sendNowWaits')}
      </Text>
    );
  return (
    <View style={styles.box}>
      <Button
        label={sendNow.isPending ? tx('jobTools.sending') : tx('jobTools.sendNowBtn')}
        size="sm"
        busy={sendNow.isPending}
        onPress={confirm}
      />
      <Text variant="caption" color="textDim">
        {tx('jobTools.sendNowNote', { when: dayTime(email.scheduledAt) })}
      </Text>
      <ErrorNote error={sendNow.error} />
    </View>
  );
}

const styles = StyleSheet.create({ box: { gap: spacing.xs } });
