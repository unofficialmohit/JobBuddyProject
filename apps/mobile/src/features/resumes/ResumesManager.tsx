import { readFile } from '@dr.pogodin/react-native-fs';
import { errorCodes, isErrorWithCode, keepLocalCopy, pick, types } from '@react-native-documents/picker';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { FileText } from 'lucide-react-native';
import { toast } from 'sonner-native';
import type { ResumeView } from '@jobbuddy/shared';
import { Button, ErrorNote, ListSkeleton, Text, TextField } from '@mobile/components/ui';
import { fieldErrors } from '@mobile/api/client';
import {
  useAddResume,
  useDeleteResume,
  useRenameResume,
  useResumes,
  useSetDefaultResume,
} from '@mobile/features/resumes/api';
import { day } from '@mobile/lib/format';
import { tx } from '@mobile/i18n';
import { radius, spacing, useTheme } from '@mobile/theme';

const MAX_BYTES = 2 * 1024 * 1024;
type Picked = { name: string; size: number; uri: string };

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

  const preview = () =>
    Alert.alert(
      resume.name,
      tx('resumes.previewBody', {
        file: resume.fileName,
        size: (resume.sizeBytes / 1024).toFixed(0),
        date: day(resume.createdAt),
      }),
    );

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
          <Text variant="caption" color="textDim" numberOfLines={1}>
            {resume.fileName}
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
          <Button size="sm" variant="outline" label={tx('resumes.preview')} onPress={preview} />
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

function AddResume() {
  const add = useAddResume();
  const [name, setName] = useState('');
  const [link, setLink] = useState('');
  const [file, setFile] = useState<Picked | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);

  const choose = async () => {
    setError(null);
    try {
      const [res] = await pick({ type: [types.pdf], mode: 'import' });
      if (!res) return;
      if ((res.size ?? 0) > MAX_BYTES) return setError(tx('resume.tooBig'));
      const [copy] = await keepLocalCopy({
        files: [{ uri: res.uri, fileName: res.name ?? 'resume.pdf' }],
        destination: 'cachesDirectory',
      });
      if (copy?.status !== 'success') return setError(tx('resume.readFailed'));
      setFile({ name: res.name ?? 'resume.pdf', size: res.size ?? 0, uri: copy.localUri });
    } catch (e) {
      if (isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED) return;
      setError(tx('resume.readFailed'));
    }
  };

  const submit = async () => {
    if (!file) return setError(tx('resume.choose'));
    setError(null);
    setReading(true);
    try {
      const contentBase64 = await readFile(decodeURI(file.uri.replace(/^file:\/\//, '')), 'base64');
      await add.mutateAsync({
        fileName: file.name,
        contentBase64,
        ...(name.trim() ? { name: name.trim() } : {}),
        ...(link.trim() ? { publicLink: link.trim() } : {}),
      });
      toast.success(tx('resumes.added'));
      setFile(null);
      setName('');
      setLink('');
    } catch {
      // upload errors show under the form
    } finally {
      setReading(false);
    }
  };

  const errors = fieldErrors(add.error);
  return (
    <View style={styles.form}>
      <Text variant="bodyMedium">{tx('resumes.addTitle')}</Text>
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
    </View>
  );
}

/** The resumes screen in settings: every resume, the default, and adding another. */
export function ResumesManager() {
  const { data: resumes, isPending, error } = useResumes();
  return (
    <View style={styles.list}>
      {isPending ? (
        <ListSkeleton rows={2} />
      ) : resumes?.length ? (
        resumes.map(r => <ResumeRow key={r.id} resume={r} />)
      ) : (
        <Text color="textDim">{tx('resumes.empty')}</Text>
      )}
      <ErrorNote error={error} />
      <AddResume />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.lg },
  card: { gap: spacing.sm, borderWidth: 1, borderRadius: radius.lg, padding: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  form: { gap: spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: spacing.xs },
  pick: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
