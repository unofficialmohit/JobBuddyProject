import { cookies } from 'next/headers';
import { FirstVisit } from '@web/features/appearance/first-visit';
import { INTRO_COOKIE } from '@web/features/appearance/intro-cookie';
import { LANGUAGE_COOKIE } from '@web/i18n';
import { AuthPitch } from '@web/features/account/auth-pitch';

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const saved = await cookies();
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <AuthPitch />
      <section className="relative flex items-center justify-center px-5 py-16">
        <div className="w-full max-w-sm">
          <FirstVisit ask={!saved.has(INTRO_COOKIE) && !saved.has(LANGUAGE_COOKIE)}>{children}</FirstVisit>
        </div>
      </section>
    </main>
  );
}
