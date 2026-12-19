import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { LANGUAGES, type Language } from '@web/i18n/languages';
import { resources } from '@web/i18n/resources';

/** The cookie that remembers the chosen language, read by the server for the first render. */
export const LANGUAGE_COOKIE = 'lang';

void i18next.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  resources,
  interpolation: { escapeValue: false },
  returnNull: false,
  initAsync: false,
});

/** A cookie value as a language the app speaks, else English. */
export const toLanguage = (value: string | undefined): Language => LANGUAGES.find(l => l.code === value)?.code ?? 'en';

/** Switch the strings to a language. Synchronous: every resource is bundled. */
export function applyLanguage(language: Language) {
  if (i18next.language !== language) void i18next.changeLanguage(language);
}

/** Every visible string goes through here. */
export const tx = (key: string, vars?: Record<string, unknown>) => i18next.t(key, vars ?? {});
