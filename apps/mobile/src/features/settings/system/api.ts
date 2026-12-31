import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import {
  mergeLogLines,
  type ClearedLogs,
  type LogLine,
  type Runtime,
  type RuntimeLogs,
  type SystemStatus,
} from '@jobbuddy/shared';
import { api, ApiError } from '@mobile/api/client';
import { qk } from '@mobile/api/keys';

const STATUS_EVERY_MS = 3000;
const LOGS_EVERY_MS = 2000;

/** true while the app is in the foreground; polling stops in the background */
function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => setActive(s === 'active'));
    return () => sub.remove();
  }, []);
  return active;
}

/**
 * Live status of both runtimes: of the server this app talks to (the embedded one in local mode, the remote API in
 * live mode). Polls every 3 s while `visible` and the app is in the foreground.
 */
export function useSystemStatus(visible: boolean) {
  const active = useAppActive();
  const poll = visible && active;
  return useQuery({
    queryKey: qk.systemStatus,
    queryFn: () => api<SystemStatus>('/system/status'),
    refetchInterval: poll ? STATUS_EVERY_MS : false,
    enabled: poll,
    retry: false,
  });
}

export type LogsState = {
  lines: LogLine[];
  /** loading until the first page; off = SYSTEM_LOGS=off; unavailable = the runtime did not answer */
  phase: 'loading' | 'live' | 'off' | 'unavailable' | 'failed';
};

/** Follows one runtime's log: every 2 s it asks for the lines after the last one it holds, while the app is in front. */
export function useRuntimeLogs(runtime: Runtime): LogsState & { clear: () => Promise<void> } {
  const active = useAppActive();
  const [state, setState] = useState<LogsState>({ lines: [], phase: 'loading' });
  // survives a trip to the background: polling resumes after the last line already held
  const cursor = useRef(0);
  // counts the clears: the answer to a poll sent before one still holds the old lines
  const clears = useRef(0);

  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tick = async () => {
      const sentAt = clears.current;
      try {
        const page = await api<RuntimeLogs>('/system/logs', { query: { runtime, after: cursor.current } });
        if (stopped) return;
        if (sentAt === clears.current) {
          cursor.current = page.nextAfter;
          const phase = page.available ? 'live' : 'unavailable';
          setState(prev => {
            const lines = mergeLogLines(prev.lines, page);
            // most polls bring nothing new: then nothing is drawn again either
            return lines === prev.lines && phase === prev.phase ? prev : { lines, phase };
          });
        }
      } catch (err) {
        if (stopped) return;
        if (err instanceof ApiError && err.code === 'LOGS_DISABLED') return setState({ lines: [], phase: 'off' });
        setState(prev => ({ ...prev, phase: 'failed' }));
      }
      timer = setTimeout(() => void tick(), LOGS_EVERY_MS);
    };

    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [runtime, active]);

  const clear = useCallback(async () => {
    const { nextAfter } = await api<ClearedLogs>(`/system/logs?runtime=${runtime}`, { method: 'DELETE' });
    clears.current++;
    cursor.current = nextAfter;
    setState({ lines: [], phase: 'live' });
  }, [runtime]);

  return { ...state, clear };
}
