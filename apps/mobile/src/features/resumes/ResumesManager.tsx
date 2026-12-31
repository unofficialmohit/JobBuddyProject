import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';
import { toast } from '@mobile/lib/toast';
import type { ResumeView } from '@jobbuddy/shared';
import {
  askFirst,
  Button,
  EmptyState,
  ErrorNote,
  GlassGroup,
  ListSkeleton,
  LoadError,
  Text,
  TextField,
} from '@mobile/components/ui';
import { useDeleteResume, useRenameResume, useResumes, useSetDefaultResume } from '@mobile/features/resumes/api';
import { ResumeFileButtons } from '@mobile/features/resumes/ResumeFileButtons';
import { fileInfo } from '@mobile/lib/format';
import { tx } from '@mobile/i18n';
import { spacing, useTheme } from '@mobile/theme';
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
    askFirst({
      title: tx('resumes.deleteTitle', { name: resume.name }),
      body: tx('resumes.deleteBody'),
      answers: [
        {
          label: tx('resumes.delete'),
          danger: true,
          onPress: () => remove.mutate(resume.id, { onSuccess: () => toast.success(tx('resumes.deleted')) }),
        },
      ],
    });

  return (
    <View style={[styles.resume, { borderBottomColor: colors.border }]}>
      <View>
        <Text variant="bodyMedium" numberOfLines={1}>
          {resume.name}
        </Text>
        <Text variant="caption" color="textDim">
          {resume.isDefault ? `${tx('resumes.defaultBadge')} · ` : ''}
          {fileInfo(resume)}
        </Text>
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
          <GlassGroup style={styles.actions}>
            <Button size="sm" variant="ghost" label={tx('common.cancel')} onPress={() => setName(null)} />
            <Button
              size="sm"
              label={tx('common.save')}
              onPress={saveName}
              busy={rename.isPending}
              disabled={!name.trim()}
            />
          </GlassGroup>
        </View>
      ) : (
        <GlassGroup style={styles.actions}>
          <ResumeFileButtons resume={resume} />
          <Button size="sm" variant="ghost" label={tx('resumes.rename')} onPress={() => setName(resume.name)} />
          {resume.isDefault ? null : (
            <Button
              size="sm"
              variant="ghost"
              label={tx('resumes.makeDefault')}
              busy={makeDefault.isPending}
              onPress={() =>
                makeDefault.mutate(resume.id, {
                  onSuccess: () => toast.success(tx('resumes.defaultSet', { name: resume.name })),
                })
              }
            />
          )}
          <Button size="sm" variant="danger" label={tx('resumes.delete')} onPress={confirmDelete} />
        </GlassGroup>
      )}
      <ErrorNote error={rename.error ?? makeDefault.error ?? remove.error} />
    </View>
  );
}

/** The resumes screen in settings: every resume and which one is the default. */
export function ResumesManager({ onAdd }: { onAdd: () => void }) {
  const { data: resumes, isPending, error, refetch } = useResumes();
  return (
    <View>
      {isPending ? (
        <ListSkeleton rows={2} />
      ) : resumes?.length ? (
        // only a deleted resume fades, not all of them when the screen closes
        <LayoutAnimationConfig skipExiting>
          <View>
            {resumes.map(r => (
              <Animated.View key={r.id} exiting={leave} layout={reflow}>
                <ResumeRow resume={r} />
              </Animated.View>
            ))}
          </View>
        </LayoutAnimationConfig>
      ) : error ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : (
        <EmptyState title={tx('resumes.empty')} action={<Button label={tx('resumes.add')} onPress={onAdd} />} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  resume: {
    gap: spacing.sm,
    marginRight: -spacing.md,
    paddingRight: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  form: { gap: spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
