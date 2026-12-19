import { Select } from '@mobile/components/ui';
import { tx } from '@mobile/i18n';
import { usePreferences, type ThemeChoice } from '@mobile/store/preferences';

/** Light, dark, or follow the phone. Takes effect at once. */
export function ThemeRow() {
  const theme = usePreferences(s => s.theme);
  const setTheme = usePreferences(s => s.setTheme);
  const options: { value: ThemeChoice; label: string }[] = [
    { value: 'system', label: tx('settingsScreen.themeSystem') },
    { value: 'light', label: tx('settingsScreen.themeLight') },
    { value: 'dark', label: tx('settingsScreen.themeDark') },
  ];
  return <Select<ThemeChoice> label={tx('settingsScreen.theme')} value={theme} options={options} onChange={setTheme} />;
}
