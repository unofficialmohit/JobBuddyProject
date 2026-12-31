import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { toast } from '@mobile/lib/toast';
import { Button, Field, FormFooter, Text, TextField } from '@mobile/components/ui';
import { useResume, useUploadResume } from '@mobile/features/account/api';
import { pickResumeFile, readResumeFile, type PickedFile } from '@mobile/features/resumes/file';
import { gap } from '@mobile/features/settings/forms/styles';
import { tx } from '@mobile/i18n';
import { errorMessage, fieldErrors } from '@mobile/api/client';
import { formError, type FormProps } from '@mobile/lib/form';
import { spacing } from '@mobile/theme';

/**
 * Upload the resume PDF. The phone has no PDF text reader, so the text is not sent from here (the server reads it
 * for the AI): your details are typed in the next step (the web app can fill them in from the resume).
 */
export function ResumeForm({ onDone, submitLabel = tx('common.save') }: FormProps) {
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
      // upload errors show above the button
    } finally {
      setReading(false);
    }
  };

  const errors = fieldErrors(upload.error);
  return (
    <View style={gap.form}>
      {resume ? (
        <Field label={tx('resume.current')}>
          <Text numberOfLines={1}>{resume.fileName}</Text>
        </Field>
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
      <FormFooter
        label={submitLabel}
        busy={reading || upload.isPending}
        onSubmit={() => void submit()}
        error={error ?? formError(upload.error)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  pick: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
