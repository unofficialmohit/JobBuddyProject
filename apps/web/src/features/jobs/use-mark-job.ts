import { useCallback } from 'react';
import { toast } from 'sonner';
import type { JobView, MatchAction } from '@jobbuddy/shared';
import { useJobAction } from '@web/features/jobs/api';
import { errorMessage } from '@web/lib/api';
import { tx } from '@web/i18n';

const SAID = { shortlist: 'jobs.list.shortlisted', dismiss: 'jobs.views.dismissed', undo: null } as const;

/** Shortlists, dismisses or restores a job, and says so with a way back. */
export function useMarkJob() {
  const { mutateAsync: act } = useJobAction();
  return useCallback(
    (job: Pick<JobView, 'id' | 'title' | 'match'>, action: MatchAction) => {
      const from = job.match.status;
      const failed = (e: unknown) => void toast.error(errorMessage(e));
      act({ id: job.id, action }).catch(failed);
      const said = SAID[action];
      toast(job.title, {
        description: said ? tx(said) : undefined,
        action: {
          label: tx('common.undo'),
          onClick: () => {
            // the server remembers one step back; after a restore the old status is set again instead
            const back = action === 'undo' ? (from === 'dismissed' ? 'dismiss' : 'shortlist') : 'undo';
            act({ id: job.id, action: back, to: from }).catch(failed);
          },
        },
      });
    },
    [act],
  );
}
