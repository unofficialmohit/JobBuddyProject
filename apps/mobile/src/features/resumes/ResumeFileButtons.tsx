import { useMutation } from '@tanstack/react-query';
import { toast } from '@mobile/lib/toast';
import type { ResumeView } from '@jobbuddy/shared';
import { errorMessage } from '@mobile/api/client';
import { Button } from '@mobile/components/ui';
import { openResume, saveResume } from '@mobile/features/resumes/file';
import { tx } from '@mobile/i18n';

const onError = (e: unknown) => toast.error(errorMessage(e));

/** Opens a resume in the phone's PDF viewer, or saves a copy of it. */
export function ResumeFileButtons({ resume }: { resume: Pick<ResumeView, 'id' | 'fileName'> }) {
  const open = useMutation({ mutationFn: openResume, onError });
  const save = useMutation({
    mutationFn: saveResume,
    onSuccess: saved => saved && toast.success(tx('jobResume.downloaded')),
    onError,
  });
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        label={tx('resumes.preview')}
        busy={open.isPending}
        onPress={() => open.mutate(resume)}
      />
      <Button
        size="sm"
        variant="outline"
        label={tx('jobResume.download')}
        busy={save.isPending}
        onPress={() => save.mutate(resume)}
      />
    </>
  );
}
