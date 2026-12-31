import { useMutation } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';
import { Upload } from '@mobile/components/ui/icons';
import { toast } from '@mobile/lib/toast';
import { Button, ErrorNote } from '@mobile/components/ui';
import { useJobResume, useUploadJobResume } from '@mobile/features/resumes/api';
import { pickResumeFile, readResumeFile } from '@mobile/features/resumes/file';
import { tx } from '@mobile/i18n';
import { spacing } from '@mobile/theme';

/** Picks a PDF and saves it as the resume of one job, in place of the one it may have. */
export function UploadJobResume({ jobId }: { jobId: string }) {
  const { data: job } = useJobResume(jobId);
  const upload = useUploadJobResume(jobId);
  const choose = useMutation({
    mutationFn: async () => {
      const file = await pickResumeFile();
      if (!file) return;
      await upload.mutateAsync(await readResumeFile(file));
      toast.success(tx('jobResume.saved'));
    },
  });
  return (
    <View style={styles.box}>
      <Button
        icon={Upload}
        variant="outline"
        label={tx(upload.isPending ? 'jobResume.uploading' : job?.own ? 'jobResume.uploadOther' : 'jobResume.upload')}
        busy={choose.isPending}
        onPress={() => choose.mutate()}
      />
      <ErrorNote error={choose.error} />
    </View>
  );
}

const styles = StyleSheet.create({ box: { gap: spacing.xs } });
