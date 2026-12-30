import { Alert, StyleSheet, View } from 'react-native';
import { Ban } from 'lucide-react-native';
import { toast } from '@mobile/lib/toast';
import type { JobDetail } from '@jobbuddy/shared';
import { errorMessage } from '@mobile/api/client';
import { Button, ErrorNote, Text } from '@mobile/components/ui';
import { useBlockCompany } from '@mobile/features/jobs/api';
import { tx } from '@mobile/i18n';
import { plural } from '@mobile/lib/format';
import { radius, spacing, useTheme } from '@mobile/theme';

type Company = Pick<JobDetail, 'company' | 'companyId' | 'companyWaiting'>;

/** Shown on a job of a blocked company, with the way back. */
export function BlockedNote({ job }: { job: Company }) {
  const { colors } = useTheme();
  const unblock = useBlockCompany();
  return (
    <View style={[styles.note, { borderColor: colors.border, backgroundColor: colors.muted }]}>
      <Text variant="small">{tx('companies.blockedNote', { company: job.company })}</Text>
      <Button
        label={tx('companies.unblock')}
        variant="outline"
        size="sm"
        busy={unblock.isPending}
        onPress={() =>
          unblock.mutate(
            { id: job.companyId, block: false },
            { onSuccess: () => toast.success(tx('companies.unblocked', { company: job.company })) },
          )
        }
        style={styles.start}
      />
      <ErrorNote error={unblock.error} />
    </View>
  );
}

/** Leaves a company's jobs out of the lists from now on; asks first, also about emails still waiting to be sent. */
export function BlockCompany({ job }: { job: Company }) {
  const block = useBlockCompany();
  const { company, companyWaiting: waiting } = job;
  const run = (cancelEmails: boolean) => () =>
    block.mutate(
      { id: job.companyId, block: true, cancelEmails },
      {
        onSuccess: ({ cancelled }) =>
          toast.success(
            cancelled
              ? tx('companies.blockedCancelled', { company, count: plural(cancelled, 'email') })
              : tx('companies.blockedToast', { company }),
          ),
        onError: e => toast.error(errorMessage(e)),
      },
    );
  const ask = () =>
    Alert.alert(tx('companies.blockTitle', { company }), tx('companies.blockBody'), [
      { text: tx('common.cancel'), style: 'cancel' },
      ...(waiting
        ? [{ text: tx('companies.blockCancel', { count: plural(waiting, 'email') }), onPress: run(true) }]
        : []),
      { text: tx('companies.block'), onPress: run(false) },
    ]);
  return (
    <Button icon={Ban} label={tx('companies.block')} variant="ghost" size="sm" busy={block.isPending} onPress={ask} />
  );
}

const styles = StyleSheet.create({
  note: {
    gap: spacing.xs,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    padding: spacing.md,
  },
  start: { alignSelf: 'flex-start' },
});
