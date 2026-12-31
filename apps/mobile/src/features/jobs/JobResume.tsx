import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { FileText } from '@mobile/components/ui/icons';
import { toast } from '@mobile/lib/toast';
import type { JobResume as JobResumeView } from '@jobbuddy/shared';
import { Button, ErrorNote, Fold, FoldSection, Select, Skeleton, Text, Touchable } from '@mobile/components/ui';
import { useJobResume, useJobResumeList, usePickJobResume, useRemoveJobResume } from '@mobile/features/resumes/api';
import { ResumeFileButtons } from '@mobile/features/resumes/ResumeFileButtons';
import { ResumeNotesList, hasNotes } from '@mobile/features/resumes/ResumeNotesList';
import { UploadJobResume } from '@mobile/features/resumes/UploadJobResume';
import { tx } from '@mobile/i18n';
import { fileInfo } from '@mobile/lib/format';
import type { AppStackParams } from '@mobile/navigation/types';
import { radius, spacing, useTheme } from '@mobile/theme';

const USUAL = 'usual';

function OwnResume({ jobId, own }: { jobId: string; own: NonNullable<JobResumeView['own']> }) {
  const { colors } = useTheme();
  const remove = useRemoveJobResume(jobId);
  const [showNotes, setShowNotes] = useState(false);
  const confirm = () =>
    Alert.alert(tx('jobResume.removeTitle'), tx('jobResume.removeBody'), [
      { text: tx('common.cancel'), style: 'cancel' },
      {
        text: tx('resumes.delete'),
        style: 'destructive',
        onPress: () => remove.mutate(undefined, { onSuccess: () => toast.success(tx('resumes.deleted')) }),
      },
    ]);
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.card }]}>
      <View style={styles.head}>
        <FileText size={22} color={colors.textDim} />
        <View style={styles.flex}>
          <Text variant="smallMedium">{fileInfo(own)}</Text>
          <Text variant="caption" color="textDim">
            {tx('jobResume.onlyHere')}
          </Text>
        </View>
      </View>
      <View style={styles.actions}>
        <ResumeFileButtons resume={own} />
        <Button size="sm" variant="ghost" label={tx('resumes.delete')} busy={remove.isPending} onPress={confirm} />
      </View>
      {own.notes && hasNotes(own.notes) ? (
        <>
          <Touchable
            accessibilityRole="button"
            accessibilityState={{ expanded: showNotes }}
            onPress={() => setShowNotes(v => !v)}
            hitSlop={12}
          >
            <Text variant="smallMedium" style={styles.link}>
              {tx('jobResume.notes')}
            </Text>
          </Touchable>
          <Fold open={showNotes}>
            <ResumeNotesList notes={own.notes} />
          </Fold>
        </>
      ) : null}
      <ErrorNote error={remove.error} />
    </View>
  );
}

/** Which resume goes with this job's emails: one of the user's, or one made for this job alone. */
export function JobResume({ jobId }: { jobId: string }) {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParams>>();
  const { data: job, error } = useJobResume(jobId);
  const { options, usual, ready } = useJobResumeList(jobId);
  const pick = usePickJobResume(jobId);
  // the new choice shows while it is being saved
  const chosen = pick.isPending ? pick.variables : job?.chosenId;
  const chosenName = !options.length
    ? tx('jobResume.none')
    : chosen && chosen === job?.own?.id
      ? tx('jobResume.onlyHere')
      : (options.find(o => o.value === (chosen ?? usual?.id))?.label ?? tx('jobResume.none'));
  return (
    <FoldSection title={tx('jobResume.title')} summary={ready ? chosenName : undefined}>
      <Text variant="small" color="textDim">
        {tx(ready && !options.length ? 'jobResume.noneYet' : 'jobResume.help')}
      </Text>
      {!ready ? (
        <Skeleton height={48} />
      ) : (
        <View style={styles.gap}>
          {options.length ? (
            <Select
              label={tx('jobTools.matchPick')}
              value={chosen ?? USUAL}
              onChange={id => pick.mutate(id === USUAL ? null : id)}
              options={[
                {
                  value: USUAL,
                  label: usual ? tx('jobResume.usual', { name: usual.name || usual.fileName }) : tx('jobResume.none'),
                },
                ...options,
              ]}
            />
          ) : (
            <Button
              label={tx('jobResume.openResumes')}
              variant="outline"
              onPress={() => navigation.navigate('SettingsForm', { form: 'resume' })}
            />
          )}
          <UploadJobResume jobId={jobId} />
        </View>
      )}
      <ErrorNote error={error ?? pick.error} />
      {job?.own ? <OwnResume jobId={jobId} own={job.own} /> : null}
    </FoldSection>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: spacing.sm },
  card: {
    gap: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    padding: spacing.md,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  link: { textDecorationLine: 'underline' },
});
