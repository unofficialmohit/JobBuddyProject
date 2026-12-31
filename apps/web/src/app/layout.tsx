import '@web/app/globals.css';
import type { Metadata, Viewport } from 'next';
import { Figtree } from 'next/font/google';
import { Providers } from '@web/app/providers';
import { cookies } from 'next/headers';
import { barColors, LOOK_COOKIE, LOOK_STYLE, lookCss, lookIcon, toLook } from '@web/features/appearance/look';
import { requestLanguage, requestTexts } from '@web/i18n/request';

const figtree = Figtree({ subsets: ['latin'], variable: '--font-figtree', display: 'swap' });

const requestLook = async () => toLook((await cookies()).get(LOOK_COOKIE)?.value);

export const generateMetadata = async (): Promise<Metadata> => ({
  title: { default: 'JobBuddy', template: '%s · JobBuddy' },
  description: (await requestTexts())('meta.description'),
  icons: { icon: { url: lookIcon(await requestLook()), type: 'image/svg+xml' } },
});

export const generateViewport = async (): Promise<Viewport> => ({ themeColor: barColors(await requestLook()) });

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const language = await requestLanguage();
  const css = lookCss(await requestLook());
  return (
    <html lang={language} className={figtree.variable} suppressHydrationWarning>
      <head>
        {/* sent with the page, so it never shows in another colour first; `useLook` rewrites it */}
        <style id={LOOK_STYLE} dangerouslySetInnerHTML={{ __html: css }} suppressHydrationWarning />
      </head>
      <body>
        <Providers language={language}>{children}</Providers>
      </body>
    </html>
  );
}
