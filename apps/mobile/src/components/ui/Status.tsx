import type { EmailStatus, MatchBucket } from '@jobbuddy/shared';
import { StyleSheet, View } from 'react-native';
import { Text } from '@mobile/components/ui/Text';
import { tx } from '@mobile/i18n';
import { useTheme, type Colors } from '@mobile/theme';

export const STATE_COLOR: Record<EmailStatus, keyof Colors> = {
  draft: 'stateDraft',
  queued: 'stateQueued',
  sending: 'stateQueued',
  sent: 'stateSent',
  replied: 'stateReplied',
  bounced: 'stateBounced',
  failed: 'stateBounced',
  cancelled: 'stateCancelled',
};

export const statusLabel = (s: EmailStatus) => tx(`status.${s}`);

/** A dot in the status colour plus its name: colour is never the only signal. */
export function StatusText({ status }: { status: EmailStatus }) {
  const { colors } = useTheme();
  const strong = status === 'replied' || status === 'bounced' || status === 'failed';
  return (
    <View style={styles.row}>
      <View style={[styles.dot, { backgroundColor: colors[STATE_COLOR[status]] }]} />
      <Text
        variant={strong ? 'smallMedium' : 'small'}
        color={strong ? STATE_COLOR[status] : status === 'draft' || status === 'cancelled' ? 'textDim' : 'text'}
      >
        {statusLabel(status)}
      </Text>
    </View>
  );
}

export const FIT_COLOR: Record<MatchBucket, keyof Colors> = {
  qualified: 'fitQualified',
  review: 'fitReview',
  rejected: 'fitRejected',
};

/** The 0–100 match score in its bucket colour; the bucket is spoken and optionally shown. */
export function FitScore({ score, bucket, showLabel }: { score: number; bucket: MatchBucket; showLabel?: boolean }) {
  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={tx('jobs.scoreLabel', { score, bucket: tx(`bucket.${bucket}`) })}
    >
      <Text variant="number" color={FIT_COLOR[bucket]}>
        {score}
      </Text>
      {showLabel ? (
        <Text variant="caption" color={FIT_COLOR[bucket]}>
          {tx(`bucket.${bucket}`)}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
