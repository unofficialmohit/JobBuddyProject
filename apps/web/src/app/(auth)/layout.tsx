import { Brand } from '@web/components/common/brand';
import { tx } from '@web/i18n';
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <section className="hidden flex-col justify-between bg-rail p-10 text-rail-foreground lg:flex">
        <Brand />
        <div className="max-w-md">
          <p className="text-3xl leading-tight font-semibold tracking-[-0.02em]">{tx('auth.pitchTitle')}</p>
          <p className="mt-4 text-rail-muted">{tx('auth.pitchBody')}</p>
        </div>
        <p className="text-sm text-rail-muted">{tx('auth.pitchFoot')}</p>
      </section>
      <section className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-sm">{children}</div>
      </section>
    </main>
  );
}
