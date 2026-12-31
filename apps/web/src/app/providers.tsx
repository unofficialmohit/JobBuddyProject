'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'next-themes';
import { createContext, use, useState } from 'react';
import { ConfirmModal } from '@web/components/ui/confirm-modal';
import { Toaster } from '@web/components/ui/sonner';
import { TooltipProvider } from '@web/components/ui/tooltip';
import { applyLanguage, LANGUAGE_COOKIE } from '@web/i18n';
import type { Language } from '@web/i18n/languages';
import { ApiError } from '@web/lib/api';

function makeClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: true,
        // a 4xx will not get better by asking again
        retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
      },
    },
  });
}

const LanguageContext = createContext<{ language: Language; setLanguage: (l: Language) => void } | null>(null);

/** The current language and a way to change it at once, without a reload. */
export function useLanguage() {
  const value = use(LanguageContext);
  if (!value) throw new Error('useLanguage outside Providers');
  return value;
}

export function Providers({ language: initial, children }: { language: Language; children: React.ReactNode }) {
  const [client] = useState(makeClient);
  const [language, setState] = useState(initial);
  // strings are bundled, so switching is synchronous and this render already reads the new language
  applyLanguage(language);
  const setLanguage = (next: Language) => {
    document.cookie = `${LANGUAGE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = next;
    setState(next);
  };
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <QueryClientProvider client={client}>
        <LanguageContext value={{ language, setLanguage }}>
          <TooltipProvider delayDuration={300}>
            {/* keyed so every screen redraws in the new language */}
            <div key={language} className="contents">
              {children}
            </div>
            <ConfirmModal />
            <Toaster />
          </TooltipProvider>
        </LanguageContext>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
