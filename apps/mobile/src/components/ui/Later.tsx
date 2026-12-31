import { useDeferredValue, type ReactNode } from 'react';

/**
 * The long part of a screen, built right after the first thing people see: the tap that opened the screen is answered at
 * once instead of waiting for all of it. Only for what stands at the end of a page, so that nothing moves when it comes.
 */
export function Later({ children }: { children: ReactNode }) {
  return useDeferredValue(true, false) ? children : null;
}
