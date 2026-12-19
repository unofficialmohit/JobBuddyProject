import { en } from '@mobile/i18n/en';
import { zh } from '@mobile/i18n/zh';
import { ru } from '@mobile/i18n/ru';
import { es } from '@mobile/i18n/es';
import { fr } from '@mobile/i18n/fr';
import { de } from '@mobile/i18n/de';
import { pt } from '@mobile/i18n/pt';
import { hi } from '@mobile/i18n/hi';
import { pa } from '@mobile/i18n/pa';
import { ja } from '@mobile/i18n/ja';
import type { Language } from '@mobile/i18n/languages';
import type { Strings } from '@mobile/i18n/types';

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
