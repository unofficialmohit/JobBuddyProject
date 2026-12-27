import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import type { DashboardSummary } from '@jobbuddy/shared';
import { api } from '@mobile/api/client';
import {
  backgroundState,
  keepRunningInBackground,
  stopBackground,
  updateBackgroundNotice,
} from '@mobile/backend/background';
import { apiMode } from '@mobile/backend/mode';
import { isScanning, siteScanQuery } from '@mobile/features/jobs/api';
import { tx } from '@mobile/i18n';
import { num } from '@mobile/lib/format';
import { useSession } from '@mobile/store/session';

const EVERY_MS = 60_000;
/** The notification follows the website scan in steps of this many sites. */
const SITES_PER_UPDATE = 5;

/**
 * Runs the background service only while emails are waiting to send or company websites are being checked: started
 * when there is something to do, stopped when it is done. After the user taps Close on the notification it stays off until the app is opened again.
 *
 * Keeps the ongoing "JobBuddy is running" notification current: today's sent count against today's limit (with the
 * warm-up ramp), what is still waiting and today's replies. Refreshes every minute, also while the app is in the
 * background, since the service keeps the app alive then. Renders nothing.
 */
export function SendingNotice() {
  const signedIn = useSession(s => !!s.accessToken);
  const enabled = apiMode === 'local' && signedIn;
  const { data, dataUpdatedAt, refetch } = useQuery({
    queryKey: ['sending-notice'],
    queryFn: async () => (await api<{ summary: DashboardSummary }>('/dashboard/summary')).summary,
    enabled,
    refetchInterval: EVERY_MS,
    refetchIntervalInBackground: true,
  });

  const { data: scan } = useQuery({
    ...siteScanQuery,
    enabled,
    refetchInterval: EVERY_MS,
    refetchIntervalInBackground: true,
  });
  const scanning = isScanning(scan);
  const sites = scanning && scan ? Math.floor(scan.done / SITES_PER_UPDATE) * SITES_PER_UPDATE : 0;
  const allSites = scan?.total ?? 0;

  /** a Close from the notification was seen; it holds until the app is left and opened again */
  const sawClose = useRef(false);
  const reopened = useRef(false);
  useEffect(() => {
    let last = AppState.currentState;
    const sub = AppState.addEventListener('change', next => {
      if (last !== 'active' && next === 'active') {
        if (sawClose.current) reopened.current = true;
        void refetch();
      }
      last = next;
    });
    return () => sub.remove();
  }, [refetch]);

  useEffect(() => {
    if (apiMode !== 'local' || !enabled || !data) return;
    const { sent, limit, replies } = data.today;
    const scanText = tx('siteScan.notifyText', { done: num(sites), total: num(allSites) });
    const title = data.queued > 0 ? tx('backend.notifyTitle', { sent, limit }) : tx('siteScan.notifyTitle');
    const text = data.queued > 0 ? tx('backend.notifyQueued', { count: data.queued, replies }) : scanText;
    void (async () => {
      const state = await backgroundState();
      // nothing waiting to send and no scan: no service, no notification
      if (data.queued === 0 && !scanning) {
        if (state.running) await stopBackground();
        return;
      }
      if (state.running) return void updateBackgroundNotice(title, text);
      if (state.closed) {
        if (!sawClose.current) {
          sawClose.current = true;
          reopened.current = false;
        }
        if (!reopened.current) return;
      }
      sawClose.current = false;
      reopened.current = false;
      await keepRunningInBackground(title, text, tx('backend.close'));
    })();
    // every fetch, even with the same numbers: the service may have been closed or stopped meanwhile
  }, [enabled, data, dataUpdatedAt, scanning, sites, allSites]);

  return null;
}
