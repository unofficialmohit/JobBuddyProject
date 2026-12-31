import { useMemo, useSyncExternalStore } from 'react';
import {
  barColors,
  fromLook,
  LOOK_COOKIE,
  LOOK_STYLE,
  lookCss,
  lookIcon,
  toLook,
  type LookChoice,
} from '@web/features/appearance/look';

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const saved = () => new RegExp(`(?:^|; )${LOOK_COOKIE}=([^;]*)`).exec(document.cookie)?.[1] ?? '';

/** Switches the whole site at once, and remembers it for a year in this browser. */
function setLook(next: LookChoice) {
  document.cookie = `${LOOK_COOKIE}=${fromLook(next)}; path=/; max-age=31536000; samesite=lax`;
  const style = document.getElementById(LOOK_STYLE);
  if (style) style.textContent = lookCss(next);
  document.querySelector('link[rel="icon"][type="image/svg+xml"]')?.setAttribute('href', lookIcon(next));
  for (const { media, color } of barColors(next))
    document.querySelector(`meta[name="theme-color"][media="${media}"]`)?.setAttribute('content', color);
  listeners.forEach(tell => tell());
}

/** The colour choice and a way to change it. */
export function useLook() {
  const cookie = useSyncExternalStore(subscribe, saved, () => '');
  return { look: useMemo(() => toLook(cookie), [cookie]), setLook };
}
