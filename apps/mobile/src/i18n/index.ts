import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { en } from '@mobile/i18n/en';

void i18next.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  resources: { en: { translation: en } },
  interpolation: { escapeValue: false },
  returnNull: false,
});

/** Every visible string goes through here (English only for now). */
export const tx = (key: string, vars?: Record<string, unknown>) => i18next.t(key, vars ?? {});
