'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import type { SuppressionReason } from '@jobbuddy/shared';
import { EmptyState, ErrorNote } from '@web/components/common/empty-state';
import { Button } from '@web/components/ui/button';
import { Input } from '@web/components/ui/input';
import { useSuppress, useSuppressions } from '@web/features/outreach/api';
import { day } from '@web/lib/format';
import { tx } from '@web/i18n';

const reasonLabel = (reason: SuppressionReason) => tx(`settings.blocked.reason.${reason}`);

/** Addresses that never get an email, whatever campaign or draft asks for them. */
export function Suppressions() {
  const { data, isPending } = useSuppressions();
  const suppress = useSuppress();
  const [email, setEmail] = useState('');

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    suppress.mutate(
      { email: email.trim() },
      {
        onSuccess: () => {
          toast.success(tx('settings.blocked.added', { email: email.trim() }));
          setEmail('');
        },
      },
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <form onSubmit={add} className="flex max-w-lg flex-wrap items-end gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm font-medium" htmlFor="suppress-email">
          {tx('settings.blocked.add')}
          <Input
            id="suppress-email"
            type="email"
            className="h-9"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder={tx('placeholders.email')}
          />
        </label>
        <Button type="submit" disabled={suppress.isPending}>
          {tx('settings.blocked.addButton')}
        </Button>
      </form>
      <ErrorNote error={suppress.error} />

      {isPending ? null : !data?.length ? (
        <EmptyState title={tx('settings.blocked.none')}>{tx('settings.blocked.noneHelp')}</EmptyState>
      ) : (
        <table className="w-full max-w-3xl text-sm">
          <caption className="sr-only">{tx('settings.blocked.caption')}</caption>
          <thead className="text-left text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="py-2 pr-4 font-medium">
                {tx('settings.blocked.colAddress')}
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                {tx('settings.blocked.colWhy')}
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                {tx('settings.blocked.colSince')}
              </th>
              <th scope="col">
                <span className="sr-only">{tx('settings.blocked.colActions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {data.map(s => (
              <tr key={s.email} className="border-b last:border-0">
                <th scope="row" className="py-2.5 pr-4 font-medium break-all">
                  {s.email}
                </th>
                <td className="py-2.5 pr-4 text-muted-foreground">{reasonLabel(s.reason)}</td>
                <td className="tabular py-2.5 pr-4 whitespace-nowrap text-muted-foreground">{day(s.createdAt)}</td>
                <td className="py-2.5 text-right">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => suppress.mutate({ email: s.email, remove: true })}
                    aria-label={tx('settings.blocked.allowLabel', { email: s.email })}
                  >
                    {tx('settings.blocked.allow')}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
