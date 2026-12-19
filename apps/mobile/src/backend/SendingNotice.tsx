import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { DashboardSummary } from '@jobbuddy/shared';
import { api } from '@mobile/api/client';
import { updateBackgroundNotice } from '@mobile/backend/background';
import { apiMode } from '@mobile/backend/mode';
import { tx } from '@mobile/i18n';
import { useSession } from '@mobile/store/session';

const EVERY_MS = 60_000;

/**
 * Keeps the ongoing "JobBuddy is running" notification current: today's sent count against today's limit (with the
 * warm-up ramp), what is still waiting and today's replies. Refreshes every minute, also while the app is in the
 * background, since the service keeps the app alive then. Renders nothing.
 */
export function SendingNotice() {
  const signedIn = useSession(s => !!s.accessToken);
  const enabled = apiMode === 'local' && signedIn;
  const { data } = useQuery({
    queryKey: ['sending-notice'],
    queryFn: async () => (await api<{ summary: DashboardSummary }>('/dashboard/summary')).summary,
    enabled,
    refetchInterval: EVERY_MS,
    refetchIntervalInBackground: true,
  });

  useEffect(() => {
    if (apiMode !== 'local') return;
    if (!enabled || !data) {
      void updateBackgroundNotice(tx('backend.serviceTitle'), tx('backend.serviceText'));
      return;
    }
    const { sent, limit, replies } = data.today;
    void updateBackgroundNotice(
      tx('backend.notifyTitle', { sent, limit }),
      data.queued > 0
        ? tx('backend.notifyQueued', { count: data.queued, replies })
        : tx('backend.notifyIdle', { replies }),
    );
  }, [enabled, data]);

  return null;
}
