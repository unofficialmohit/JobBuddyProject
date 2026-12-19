import '@web/app/globals.css';
import type { Metadata } from 'next';
import { Figtree } from 'next/font/google';
import { Providers } from '@web/app/providers';

const figtree = Figtree({ subsets: ['latin'], variable: '--font-figtree', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'JobBuddy', template: '%s · JobBuddy' },
  description: 'Find jobs that fit, reach the people hiring, and follow up on time.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={figtree.variable} suppressHydrationWarning>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
