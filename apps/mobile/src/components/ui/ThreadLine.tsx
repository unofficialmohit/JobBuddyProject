import type { EmailStatus } from '@jobbuddy/shared';
import { StyleSheet, View } from 'react-native';
import { STATE_COLOR, statusLabel } from '@mobile/components/ui/Status';
import { tx } from '@mobile/i18n';
import { useTheme } from '@mobile/theme';

type Step = { step: number; status: EmailStatus };

const PENDING: EmailStatus[] = ['draft', 'queued', 'sending'];

/**
 * One email thread drawn as a line of stops: the first email, then each follow-up.
 * A filled stop has gone out (or ended); a ring is still to come.
 */
export function ThreadLine({ steps }: { steps: Step[] }) {
  const { colors } = useTheme();
  const ordered = [...steps].sort((a, b) => a.step - b.step);
  const label = ordered
    .map(
      s => `${s.step === 0 ? tx('outbox.firstEmail') : tx('outbox.followUp', { n: s.step })}: ${statusLabel(s.status)}`,
    )
    .join('; ');
  return (
    <View style={styles.row} accessible accessibilityLabel={label}>
      {ordered.map((s, i) => {
        const pending = PENDING.includes(s.status);
        const ended = s.status === 'cancelled';
        const next = ordered[i + 1];
        const lineDone = next && !PENDING.includes(next.status) && next.status !== 'cancelled';
        return (
          <View key={s.step} style={styles.row}>
            <View
              style={[
                styles.stop,
                pending || ended
                  ? {
                      backgroundColor: colors.background,
                      borderColor: pending ? colors.stateQueued : colors.stateCancelled,
                      borderStyle: ended ? 'dashed' : 'solid',
                    }
                  : { backgroundColor: colors[STATE_COLOR[s.status]], borderColor: 'transparent' },
              ]}
            />
            {next ? (
              <View style={[styles.line, { backgroundColor: lineDone ? colors.stateSent : colors.border }]} />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  stop: { width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
  line: { width: 18, height: 2 },
});
