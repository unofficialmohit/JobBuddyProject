import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { toast } from '@mobile/lib/toast';
import { Button, ErrorNote, Screen, Text, TextField } from '@mobile/components/ui';
import { errorMessage, fieldErrors } from '@mobile/api/client';
import { useAddResume } from '@mobile/features/resumes/api';
import { pickResumeFile, readResumeFile, type PickedFile } from '@mobile/features/resumes/file';
import { BackBar } from '@mobile/features/settings/parts/BackBar';
import { tx } from '@mobile/i18n';
import { leave } from '@mobile/navigation/actions';
import type { AppScreen } from '@mobile/navigation/types';
import { spacing } from '@mobile/theme';

/** Settings → Resume → Add: its name, the PDF and an optional link. Goes back to the list once it is saved. */
export function AddResumeScreen({ navigation }: AppScreen<'AddResume'>) {
  const add = useAddResume();
  const [name, setName] = useState('');
  const [link, setLink] = useState('');
  const [file, setFile] = useState<PickedFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);

  const choose = async () => {
    setError(null);
    try {
      const picked = await pickResumeFile();
      if (picked) setFile(picked);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const submit = async () => {
    if (!file) return setError(tx('resume.choose'));
    setError(null);
    setReading(true);
    try {
      await add.mutateAsync({
        ...(await readResumeFile(file)),
        ...(name.trim() ? { name: name.trim() } : {}),
        ...(link.trim() ? { publicLink: link.trim() } : {}),
      });
      toast.success(tx('resumes.added'));
      leave(navigation);
    } catch {
      // upload errors show under the form
    } finally {
      setReading(false);
    }
  };

  const errors = fieldErrors(add.error);
  return (
    <Screen
      preset="form"
      edges={['top', 'bottom']}
      header={<BackBar title={tx('resumes.addTitle')} onBack={() => leave(navigation)} />}
      contentStyle={styles.form}
    >
      <TextField
        label={tx('resumes.nameLabel')}
        optional
        placeholder={tx('resumes.namePlaceholder')}
        hint={tx('resumes.nameHint')}
        value={name}
        onChangeText={setName}
        maxLength={60}
        error={errors.name}
      />
      <View style={styles.pick}>
        <Button variant="outline" label={tx('resume.pick')} onPress={() => void choose()} />
        <Text variant="small" color={file ? 'text' : 'textDim'} style={styles.flex} numberOfLines={2}>
          {file ? file.name : tx('resume.pickHint')}
        </Text>
      </View>
      <TextField
        label={tx('resume.link')}
        optional
        value={link}
        onChangeText={setLink}
        placeholder={tx('placeholders.resumeUrl')}
        keyboardType="url"
        autoCapitalize="none"
        error={errors.publicLink}
        hint={tx('resume.linkHint')}
      />
      {error ? (
        <Text variant="small" color="danger">
          {error}
        </Text>
      ) : (
        <ErrorNote error={Object.keys(errors).length ? null : add.error} />
      )}
      <Button
        label={reading || add.isPending ? tx('resumes.adding') : tx('resumes.add')}
        onPress={() => void submit()}
        busy={reading || add.isPending}
        block
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.md },
  pick: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
});
