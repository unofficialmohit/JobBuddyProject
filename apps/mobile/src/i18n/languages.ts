/**
 * Languages the app is translated into. Names are written in their own language so anyone can find theirs; `mark` is
 * the language in its own letters, small enough for an icon.
 */
export const LANGUAGES = [
  { code: 'en', name: 'English', mark: 'EN' },
  { code: 'hi', name: 'हिन्दी', mark: 'हि' },
  { code: 'pa', name: 'ਪੰਜਾਬੀ', mark: 'ਪੰ' },
  { code: 'zh', name: '简体中文', mark: '中' },
  { code: 'ru', name: 'Русский', mark: 'РУ' },
  { code: 'ja', name: '日本語', mark: 'あ' },
  { code: 'es', name: 'Español', mark: 'ES' },
  { code: 'fr', name: 'Français', mark: 'FR' },
  { code: 'de', name: 'Deutsch', mark: 'DE' },
  { code: 'pt', name: 'Português', mark: 'PT' },
] as const;

export type Language = (typeof LANGUAGES)[number]['code'];
