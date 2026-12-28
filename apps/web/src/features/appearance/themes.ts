import { Moon, Sun, SunMoon } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useSyncExternalStore } from 'react';

const THEMES = [
  { value: 'system', labelKey: 'settings.appearance.themeSystem', icon: SunMoon },
  { value: 'light', labelKey: 'settings.appearance.themeLight', icon: Sun },
  { value: 'dark', labelKey: 'settings.appearance.themeDark', icon: Moon },
] as const;

const noop = () => () => {};

/** The theme choices, the current one, and a way to change it at once. */
export function useThemeChoice() {
  const { theme, setTheme } = useTheme();
  // the saved theme is only known in the browser; "system" on the server avoids a mismatch
  const mounted = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  const current = THEMES.find(t => mounted && t.value === theme) ?? THEMES[0];
  return { themes: THEMES, current, setTheme };
}
