import { Appearance } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Language } from '@mobile/i18n/languages';
import { mmkvStorage } from '@mobile/lib/storage';

export type ThemeChoice = 'system' | 'light' | 'dark';

type PreferencesState = {
  language: Language | null;
  theme: ThemeChoice;
  /** the first-open pages (language, theme) were answered */
  introDone: boolean;
  setLanguage: (language: Language) => void;
  setTheme: (theme: ThemeChoice) => void;
  finishIntro: () => void;
};

/** Someone who already used the app (they signed in, or chose something) before it had first-open pages. */
const usedBefore = ['session', 'preferences'].some(name => mmkvStorage.getItem(name) !== null);

/** Choices kept on this phone only. A null language means: follow the phone's language. */
export const usePreferences = create<PreferencesState>()(
  persist(
    set => ({
      language: null,
      theme: 'system',
      introDone: usedBefore,
      setLanguage: language => set({ language }),
      setTheme: theme => set({ theme }),
      finishIntro: () => set({ introDone: true }),
    }),
    { name: 'preferences', storage: createJSONStorage(() => mmkvStorage) },
  ),
);

/** Light or dark for the whole app (and native parts like dialogs), switched live: every useColorScheme() follows it. */
const applyTheme = (theme: ThemeChoice) => Appearance.setColorScheme(theme === 'system' ? 'unspecified' : theme);
applyTheme(usePreferences.getState().theme);
usePreferences.subscribe((s, prev) => {
  if (s.theme !== prev.theme) applyTheme(s.theme);
});
