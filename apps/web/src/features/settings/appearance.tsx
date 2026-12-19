'use client';

import { useTheme } from 'next-themes';
import { useSyncExternalStore } from 'react';
import { NativeSelect } from '@web/components/common/native-select';
import { useLanguage } from '@web/app/providers';
import { tx } from '@web/i18n';
import { LANGUAGES, type Language } from '@web/i18n/languages';

const noop = () => () => {};

/** Theme and language for this browser. Both apply at once, without a reload. */
export function Appearance() {
  const { theme, setTheme } = useTheme();
  const { language, setLanguage } = useLanguage();
  // the saved theme is only known in the browser; render "system" on the server to avoid a mismatch
  const mounted = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );

  return (
    <div className="grid max-w-md gap-6">
      <label className="grid gap-2 text-sm font-medium">
        {tx('settings.appearance.theme')}
        <NativeSelect value={mounted ? (theme ?? 'system') : 'system'} onChange={e => setTheme(e.target.value)}>
          <option value="system">{tx('settings.appearance.themeSystem')}</option>
          <option value="light">{tx('settings.appearance.themeLight')}</option>
          <option value="dark">{tx('settings.appearance.themeDark')}</option>
        </NativeSelect>
      </label>
      <label className="grid gap-2 text-sm font-medium">
        {tx('settings.appearance.language')}
        <NativeSelect value={language} onChange={e => setLanguage(e.target.value as Language)}>
          {LANGUAGES.map(l => (
            <option key={l.code} value={l.code} lang={l.code}>
              {l.name}
            </option>
          ))}
        </NativeSelect>
      </label>
    </div>
  );
}
