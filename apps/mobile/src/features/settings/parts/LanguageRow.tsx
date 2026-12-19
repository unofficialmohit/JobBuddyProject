import { Select } from '@mobile/components/ui';
import { tx } from '@mobile/i18n';
import { LANGUAGES, type Language } from '@mobile/i18n/languages';
import { usePreferences } from '@mobile/store/preferences';

type Choice = Language | 'device';

/** Pick the app's language, or follow the phone's. Kept on this phone only. */
export function LanguageRow() {
  const language = usePreferences(s => s.language);
  const setLanguage = usePreferences(s => s.setLanguage);
  const clear = () => usePreferences.setState({ language: null });
  const options = [
    { value: 'device' as const, label: tx('settingsScreen.languageDevice') },
    ...LANGUAGES.map(l => ({ value: l.code, label: l.name })),
  ];
  return (
    <Select<Choice>
      label={tx('settingsScreen.language')}
      value={language ?? 'device'}
      options={options}
      onChange={v => (v === 'device' ? clear() : setLanguage(v))}
    />
  );
}
