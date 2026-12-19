import type { AuthResponse, PublicUser } from '@jobbuddy/shared';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { mmkvStorage } from '@mobile/lib/storage';

type SessionState = {
  user: PublicUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  signIn: (res: AuthResponse) => void;
  setTokens: (accessToken: string, refreshToken: string) => void;
  signOut: () => void;
};

/** The signed-in user and their tokens, kept in MMKV so the session survives restarts. */
export const useSession = create<SessionState>()(
  persist(
    set => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      signIn: ({ user, tokens }) => set({ user, accessToken: tokens.accessToken, refreshToken: tokens.refreshToken }),
      setTokens: (accessToken, refreshToken) => set({ accessToken, refreshToken }),
      signOut: () => set({ user: null, accessToken: null, refreshToken: null }),
    }),
    { name: 'session', storage: createJSONStorage(() => mmkvStorage) },
  ),
);
