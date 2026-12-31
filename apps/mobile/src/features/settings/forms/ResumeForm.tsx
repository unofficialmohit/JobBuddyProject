import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { FileText } from '@mobile/components/ui/icons';
import { toast } from '@mobile/lib/toast';
import { Button, ErrorNote, Text, TextField } from '@mobile/components/ui';
import { useResume, useUploadResume } from '@mobile/features/account/api';
import { pickResumeFile, readResumeFile, type PickedFile } from '@mobile/features/resumes/file';
import { FormFooter } from '@mobile/features/settings/forms/FormFooter';
import { gap } from '@mobile/features/settings/forms/styles';
import { tx } from '@mobile/i18n';
import { errorMessage, fieldErrors } from '@mobile/api/client';
import type { FormProps } from '@mobile/lib/form';
import { radius, spacing, useTheme } from '@mobile/theme';

/**
 * Upload the resume PDF. The phone has no PDF text reader, so the text is not sent from here (the server reads it
 * for the AI): your details are typed in the next step (the web app can fill them in from the resume).
 */
export function ResumeForm({ onDone, submitLabel = tx('common.save') }: FormProps) {
  const { colors } = useTheme();
  const { data: resume } = useResume();
  const upload = useUploadResume();
  const [file, setFile] = useState<PickedFile | null>(null);
  const [link, setLink] = useState('');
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
    if (!file) {
      if (resume) return onDone?.();
      return setError(tx('resume.choose'));
    }
    setError(null);
    setReading(true);
    try {
      await upload.mutateAsync({
        ...(await readResumeFile(file)),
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
    borderCurve: 'continuous',
    padding: spacing.md,
  },
  pick: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
