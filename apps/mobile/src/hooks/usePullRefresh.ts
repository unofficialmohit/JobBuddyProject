import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * The pull-to-refresh spinner, shown only while a pull the user made is running. Background refetches (tab focus,
 * reconnect, invalidation after a save) update the data quietly without it.
 */
export function usePullRefresh(...refetches: (() => Promise<unknown>)[]) {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const latest = useRef(refetches);
  useEffect(() => {
    latest.current = refetches;
  });
  const onRefresh = useCallback(() => {
    setIsRefreshing(true);
    void Promise.allSettled(latest.current.map(r => r())).finally(() => setIsRefreshing(false));
  }, []);
  return { isRefreshing, onRefresh };
}
