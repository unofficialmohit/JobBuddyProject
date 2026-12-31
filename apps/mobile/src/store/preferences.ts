import { Appearance } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Language } from '@mobile/i18n/languages';
import { mmkvStorage } from '@mobile/lib/storage';
import { DEFAULT_COLOR, setLook, type ColorChoice } from '@mobile/theme/look';

export type ThemeChoice = 'system' | 'light' | 'dark';

type PreferencesState = {
  language: Language | null;
  theme: ThemeChoice;
  color: ColorChoice;
  /** the dark theme on pure black */
  black: boolean;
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
      color: DEFAULT_COLOR,
      black: false,
      introDone: usedBefore,
      setLanguage: language => set({ language }),
      setTheme: theme => set({ theme }),
      finishIntro: () => set({ introDone: true }),
    }),
    {
      name: 'preferences',
      storage: createJSONStorage(() => mmkvStorage),
      version: 3,
      // a default is saved along with any other choice, so the one of that version was not chosen
      migrate: (saved, version) => {
        const { color = 'green', ...rest } = saved as Partial<PreferencesState>;
        return { ...rest, color: color === ['green', 'teal', 'sky'][version] ? DEFAULT_COLOR : color };
      },
    },
  ),
);

/** Light or dark for the whole app (and native parts like dialogs), switched live: every useColorScheme() follows it. */
const applyTheme = (theme: ThemeChoice) => Appearance.setColorScheme(theme === 'system' ? 'unspecified' : theme);
const start = usePreferences.getState();
applyTheme(start.theme);
setLook(start.color, start.black);
usePreferences.subscribe((s, prev) => {
  if (s.theme !== prev.theme) applyTheme(s.theme);
  if (s.color !== prev.color || s.black !== prev.black) setLook(s.color, s.black);
});
