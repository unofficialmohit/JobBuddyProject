import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { toast } from '@mobile/lib/toast';
import type { JobResume as JobResumeView } from '@jobbuddy/shared';
import {
  askFirst,
  Button,
  ErrorNote,
  Fold,
  FoldSection,
  GlassGroup,
  Select,
  Skeleton,
  Text,
  Touchable,
} from '@mobile/components/ui';
import { useJobResume, useJobResumeList, usePickJobResume, useRemoveJobResume } from '@mobile/features/resumes/api';
import { ResumeFileButtons } from '@mobile/features/resumes/ResumeFileButtons';
import { ResumeNotesList, hasNotes } from '@mobile/features/resumes/ResumeNotesList';
import { UploadJobResume } from '@mobile/features/resumes/UploadJobResume';
import { tx } from '@mobile/i18n';
import { fileInfo } from '@mobile/lib/format';
import type { AppStackParams } from '@mobile/navigation/types';
import { spacing } from '@mobile/theme';

const USUAL = 'usual';

function OwnResume({ jobId, own }: { jobId: string; own: NonNullable<JobResumeView['own']> }) {
  const remove = useRemoveJobResume(jobId);
  const [showNotes, setShowNotes] = useState(false);
  const confirm = () =>
    askFirst({
      title: tx('jobResume.removeTitle'),
      body: tx('jobResume.removeBody'),
      answers: [
        {
          label: tx('resumes.delete'),
          danger: true,
          onPress: () => remove.mutate(undefined, { onSuccess: () => toast.success(tx('resumes.deleted')) }),
        },
      ],
    });
  return (
    <View style={styles.own}>
      <View>
        <Text variant="smallMedium">{fileInfo(own)}</Text>
        <Text variant="caption" color="textDim">
          {tx('jobResume.onlyHere')}
        </Text>
      </View>
      <GlassGroup style={styles.actions}>
        <ResumeFileButtons resume={own} />
        <Button size="sm" variant="danger" label={tx('resumes.delete')} busy={remove.isPending} onPress={confirm} />
      </GlassGroup>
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
  gap: { gap: spacing.sm },
  own: { gap: spacing.xs, paddingTop: spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  link: { textDecorationLine: 'underline' },
});
