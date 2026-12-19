import { en } from '@web/i18n/en';
import { zh } from '@web/i18n/zh';
import { ru } from '@web/i18n/ru';
import { es } from '@web/i18n/es';
import { fr } from '@web/i18n/fr';
import { de } from '@web/i18n/de';
import { pt } from '@web/i18n/pt';
import { hi } from '@web/i18n/hi';
import { pa } from '@web/i18n/pa';
import { ja } from '@web/i18n/ja';
import type { Language } from '@web/i18n/languages';
import type { Strings } from '@web/i18n/types';

/** Every language's strings, keyed by code. Missing keys fall back to English. */
export const resources: Partial<Record<Language, { translation: Strings }>> = {
  en: { translation: en },
  hi: { translation: hi },
  pa: { translation: pa },
  ja: { translation: ja },
  fr: { translation: fr },
  de: { translation: de },
  pt: { translation: pt },
  es: { translation: es },
  ru: { translation: ru },
  zh: { translation: zh },
};
