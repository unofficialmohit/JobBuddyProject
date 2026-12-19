export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <section className="hidden flex-col justify-between bg-rail p-10 text-rail-foreground lg:flex">
        <p className="text-lg font-semibold">JobBuddy</p>
        <div className="max-w-md">
          <p className="text-3xl leading-tight font-semibold tracking-[-0.02em]">
            Find jobs that fit, write to the people hiring, follow up on time.
          </p>
          <p className="mt-4 text-rail-muted">
            Jobs are scored against your skills with a reason for every point. Every email waits for your approval
            before it goes out from your own mailbox.
          </p>
        </div>
        <p className="text-sm text-rail-muted">Your data stays in your own database.</p>
      </section>
      <section className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-sm">{children}</div>
      </section>
    </main>
  );
}
