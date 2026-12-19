import { readFile } from '@dr.pogodin/react-native-fs';
import { errorCodes, isErrorWithCode, keepLocalCopy, pick, types } from '@react-native-documents/picker';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { FileText } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { Button, ErrorNote, Text, TextField } from '@mobile/components/ui';
import { useResume, useUploadResume } from '@mobile/features/account/api';
import { FormFooter } from '@mobile/features/settings/forms/FormFooter';
import { gap } from '@mobile/features/settings/forms/styles';
import { tx } from '@mobile/i18n';
import { fieldErrors } from '@mobile/api/client';
import type { FormProps } from '@mobile/lib/form';
import { radius, spacing, useTheme } from '@mobile/theme';

const MAX_BYTES = 2 * 1024 * 1024;
type Picked = { name: string; size: number; uri: string };

/**
 * Upload the resume PDF. The phone has no PDF text reader, so the text is not sent from here: your details are
 * typed in the next step (the web app can fill them in from the resume).
 */
export function ResumeForm({ onDone, submitLabel = tx('common.save') }: FormProps) {
  const { colors } = useTheme();
  const { data: resume } = useResume();
  const upload = useUploadResume();
  const [file, setFile] = useState<Picked | null>(null);
  const [link, setLink] = useState('');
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
    if (!file) {
      if (resume) return onDone?.();
      return setError(tx('resume.choose'));
    }
    setError(null);
    setReading(true);
    try {
      const contentBase64 = await readFile(decodeURI(file.uri.replace(/^file:\/\//, '')), 'base64');
      await upload.mutateAsync({
        fileName: file.name,
        contentBase64,
        ...(link.trim() ? { publicLink: link.trim() } : {}),
      });
      toast.success(tx('resume.saved'));
      setFile(null);
      onDone?.();
    } catch {
      // upload errors show under the form
    } finally {
      setReading(false);
    }
  };

  const errors = fieldErrors(upload.error);
  return (
    <View style={gap.form}>
      {resume ? (
        <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.card }]}>
          <FileText size={22} color={colors.textDim} />
          <View style={gap.cell}>
            <Text variant="bodyMedium" numberOfLines={1}>
              {resume.fileName}
            </Text>
            <Text variant="caption" color="textDim">
              {tx('resume.current')}
            </Text>
          </View>
        </View>
      ) : null}
      <View style={styles.pick}>
        <Button
          variant="outline"
          label={resume ? tx('resume.replace') : tx('resume.pick')}
          onPress={() => void choose()}
        />
        <Text variant="small" color={file ? 'text' : 'textDim'} style={gap.cell} numberOfLines={2}>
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
        <ErrorNote error={Object.keys(errors).length ? null : upload.error} />
      )}
      <FormFooter label={submitLabel} busy={reading || upload.isPending} onSubmit={() => void submit()} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  pick: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
