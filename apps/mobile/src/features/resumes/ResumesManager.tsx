import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { FileText } from '@mobile/components/ui/icons';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';
import { toast } from '@mobile/lib/toast';
import type { ResumeView } from '@jobbuddy/shared';
import { Button, EmptyState, ErrorNote, ListSkeleton, Text, TextField } from '@mobile/components/ui';
import { useDeleteResume, useRenameResume, useResumes, useSetDefaultResume } from '@mobile/features/resumes/api';
import { ResumeFileButtons } from '@mobile/features/resumes/ResumeFileButtons';
import { fileInfo } from '@mobile/lib/format';
import { tx } from '@mobile/i18n';
import { radius, spacing, useTheme } from '@mobile/theme';
import { leave, reflow } from '@mobile/theme/motion';

function ResumeRow({ resume }: { resume: ResumeView }) {
  const { colors } = useTheme();
  const rename = useRenameResume();
  const makeDefault = useSetDefaultResume();
  const remove = useDeleteResume();
  const [name, setName] = useState<string | null>(null); // non-null while renaming

  const saveName = () => {
    const next = (name ?? '').trim();
    if (!next || next === resume.name) return setName(null);
    rename.mutate(
      { id: resume.id, name: next },
      {
        onSuccess: () => {
          toast.success(tx('resumes.renamed'));
          setName(null);
        },
      },
    );
  };

  const confirmDelete = () =>
    Alert.alert(tx('resumes.deleteTitle', { name: resume.name }), tx('resumes.deleteBody'), [
      { text: tx('common.cancel'), style: 'cancel' },
      {
        text: tx('resumes.delete'),
        style: 'destructive',
        onPress: () => remove.mutate(resume.id, { onSuccess: () => toast.success(tx('resumes.deleted')) }),
      },
    ]);

  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.card }]}>
      <View style={styles.head}>
        <FileText size={22} color={colors.textDim} />
        <View style={styles.flex}>
          <Text variant="bodyMedium" numberOfLines={1}>
            {resume.name}
            {resume.isDefault ? `  ·  ${tx('resumes.defaultBadge')}` : ''}
          </Text>
          <Text variant="caption" color="textDim">
            {fileInfo(resume)}
          </Text>
        </View>
      </View>
      {name !== null ? (
        <View style={styles.form}>
          <TextField
            label={tx('resumes.nameLabel')}
            placeholder={tx('resumes.namePlaceholder')}
            value={name}
            onChangeText={setName}
            maxLength={60}
          />
          <View style={styles.actions}>
            <Button size="sm" variant="ghost" label={tx('common.cancel')} onPress={() => setName(null)} />
            <Button
              size="sm"
              label={tx('common.save')}
              onPress={saveName}
              busy={rename.isPending}
              disabled={!name.trim()}
            />
          </View>
        </View>
      ) : (
        <View style={styles.actions}>
          <ResumeFileButtons resume={resume} />
          <Button size="sm" variant="outline" label={tx('resumes.rename')} onPress={() => setName(resume.name)} />
          {resume.isDefault ? null : (
            <Button
              size="sm"
              variant="outline"
              label={tx('resumes.makeDefault')}
              busy={makeDefault.isPending}
              onPress={() =>
                makeDefault.mutate(resume.id, {
                  onSuccess: () => toast.success(tx('resumes.defaultSet', { name: resume.name })),
                })
              }
            />
          )}
          <Button size="sm" variant="ghost" label={tx('resumes.delete')} onPress={confirmDelete} />
        </View>
      )}
      <ErrorNote error={rename.error ?? makeDefault.error ?? remove.error} />
    </View>
  );
}

/** The resumes screen in settings: every resume and which one is the default. */
export function ResumesManager({ onAdd }: { onAdd: () => void }) {
  const { data: resumes, isPending, error } = useResumes();
  return (
    <View style={styles.list}>
      {isPending ? (
        <ListSkeleton rows={2} />
      ) : resumes?.length ? (
        // only a deleted resume fades, not all of them when the screen closes
        <LayoutAnimationConfig skipExiting>
          <View style={styles.list}>
            {resumes.map(r => (
              <Animated.View key={r.id} exiting={leave} layout={reflow}>
                <ResumeRow resume={r} />
              </Animated.View>
            ))}
          </View>
        </LayoutAnimationConfig>
      ) : error ? null : (
        <EmptyState title={tx('resumes.empty')} action={<Button label={tx('resumes.add')} onPress={onAdd} />} />
      )}
      <ErrorNote error={error} />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.lg },
  card: { gap: spacing.sm, borderWidth: 1, borderRadius: radius.lg, borderCurve: 'continuous', padding: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  form: { gap: spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: spacing.xs },
});
