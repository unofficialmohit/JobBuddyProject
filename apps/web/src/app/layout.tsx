import '@web/app/globals.css';
import type { Metadata } from 'next';
import { Figtree } from 'next/font/google';
import { Providers } from '@web/app/providers';
import { cookies } from 'next/headers';
import { LANGUAGE_COOKIE, toLanguage, tx, applyLanguage } from '@web/i18n';

const figtree = Figtree({ subsets: ['latin'], variable: '--font-figtree', display: 'swap' });

const requestLanguage = async () => toLanguage((await cookies()).get(LANGUAGE_COOKIE)?.value);

export const generateMetadata = async (): Promise<Metadata> => {
  applyLanguage(await requestLanguage());
  return {
    title: { default: 'JobBuddy', template: '%s · JobBuddy' },
    description: tx('meta.description'),
  };
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const language = await requestLanguage();
  applyLanguage(language);
  return (
    <html lang={language} className={figtree.variable} suppressHydrationWarning>
      <body>
        <Providers language={language}>{children}</Providers>
      </body>
    </html>
  );
}
