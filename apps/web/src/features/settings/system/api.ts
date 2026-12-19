'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { mergeLogLines, type LogLine, type Runtime, type RuntimeLogs, type SystemStatus } from '@jobbuddy/shared';
import { ApiError, api } from '@web/lib/api';
import { qk } from '@web/lib/query-keys';

const STATUS_EVERY_MS = 3000;
const LOGS_EVERY_MS = 2000;

/** Live status of both runtimes. TanStack pauses the polling while the tab is hidden. */
export const useSystemStatus = () =>
  useQuery({
    queryKey: qk.systemStatus,
    queryFn: () => api<SystemStatus>('/system/status'),
    refetchInterval: STATUS_EVERY_MS,
    refetchIntervalInBackground: false,
    retry: false,
  });

export type LogsState = {
  lines: LogLine[];
  /** loading until the first page; off = SYSTEM_LOGS=off; unavailable = the runtime did not answer */
  phase: 'loading' | 'live' | 'off' | 'unavailable' | 'failed';
};

/** Follows one runtime's log: every 2 s it asks for the lines after the last one it holds. Starts empty on every mount. */
export function useRuntimeLogs(runtime: Runtime): LogsState {
  const [state, setState] = useState<LogsState>({ lines: [], phase: 'loading' });

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let after = 0;

    const tick = async () => {
      let next: LogsState['phase'] = 'live';
      if (!document.hidden) {
        try {
          const page = await api<RuntimeLogs>('/system/logs', { query: { runtime, after } });
          if (stopped) return;
          after = page.nextAfter;
          next = page.available ? 'live' : 'unavailable';
          setState(prev => ({ lines: mergeLogLines(prev.lines, page), phase: next }));
        } catch (err) {
          if (stopped) return;
          if (err instanceof ApiError && err.code === 'LOGS_DISABLED') {
            setState({ lines: [], phase: 'off' });
            return; // nothing to follow
          }
          setState(prev => ({ ...prev, phase: 'failed' }));
        }
      }
      timer = setTimeout(() => void tick(), LOGS_EVERY_MS);
    };
    void tick();

    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [runtime]);

  return state;
}
