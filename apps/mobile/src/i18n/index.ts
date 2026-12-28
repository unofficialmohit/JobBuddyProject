import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { resources } from '@mobile/i18n/resources';
import { LANGUAGES, type Language } from '@mobile/i18n/languages';
import { usePreferences } from '@mobile/store/preferences';

/** The phone's language when the app speaks it, else English. */
function deviceLanguage(): Language {
  const tag = Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase();
  return LANGUAGES.find(l => tag === l.code || tag.startsWith(`${l.code}-`))?.code ?? 'en';
}

const currentLanguage = (): Language => usePreferences.getState().language ?? deviceLanguage();

/** The language the app speaks right now: the chosen one, else the phone's. */
export const useLanguage = (): Language => usePreferences(s => s.language) ?? deviceLanguage();

void i18next.use(initReactI18next).init({
  lng: currentLanguage(),
  fallbackLng: 'en',
  resources,
  initAsync: false,
  interpolation: { escapeValue: false },
  returnNull: false,
});

usePreferences.subscribe(s => {
  const next = s.language ?? deviceLanguage();
  if (next !== i18next.language) void i18next.changeLanguage(next);
});

/** Every visible string goes through here. */
export const tx = (key: string, vars?: Record<string, unknown>) => i18next.t(key, vars ?? {});
