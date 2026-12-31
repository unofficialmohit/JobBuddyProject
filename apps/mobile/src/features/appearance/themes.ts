import { Moon, Sun, SunMoon } from '@mobile/components/ui/icons';
import type { MenuOption } from '@mobile/components/ui';
import { tx } from '@mobile/i18n';
import type { ThemeChoice } from '@mobile/store/preferences';

/** The theme choices in the current language, each with its icon. */
export const themeOptions = () =>
  [
    { value: 'system', label: tx('settingsScreen.themeSystem'), icon: SunMoon },
    { value: 'light', label: tx('settingsScreen.themeLight'), icon: Sun },
    { value: 'dark', label: tx('settingsScreen.themeDark'), icon: Moon },
  ] as const satisfies MenuOption<ThemeChoice>[];
