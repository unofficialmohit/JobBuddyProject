'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import type { SuppressionReason } from '@jobbuddy/shared';
import { EmptyState, ErrorNote } from '@web/components/common/empty-state';
import { Button } from '@web/components/ui/button';
import { Input } from '@web/components/ui/input';
import { useSuppress, useSuppressions } from '@web/features/outreach/api';
import { day } from '@web/lib/format';

const REASON: Record<SuppressionReason, string> = {
  bounced: 'Bounced',
  opt_out: 'Asked not to be emailed',
  manual: 'Added by you',
};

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
          toast.success(`${email.trim()} will not be emailed`);
          setEmail('');
        },
      },
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <form onSubmit={add} className="flex max-w-lg flex-wrap items-end gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm font-medium" htmlFor="suppress-email">
          Add an address
          <Input
            id="suppress-email"
            type="email"
            className="h-9"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="name@company.com"
          />
        </label>
        <Button type="submit" disabled={suppress.isPending}>
          Add
        </Button>
      </form>
      <ErrorNote error={suppress.error} />

      {isPending ? null : !data?.length ? (
        <EmptyState title="No blocked addresses">
          Bounced addresses and people who reply “no” are added here automatically.
        </EmptyState>
      ) : (
        <table className="w-full max-w-3xl text-sm">
          <caption className="sr-only">Addresses that are never emailed</caption>
          <thead className="text-left text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="py-2 pr-4 font-medium">
                Address
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Why
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Since
              </th>
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {data.map(s => (
              <tr key={s.email} className="border-b last:border-0">
                <th scope="row" className="py-2.5 pr-4 font-medium break-all">
                  {s.email}
                </th>
                <td className="py-2.5 pr-4 text-muted-foreground">{REASON[s.reason]}</td>
                <td className="tabular py-2.5 pr-4 whitespace-nowrap text-muted-foreground">{day(s.createdAt)}</td>
                <td className="py-2.5 text-right">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => suppress.mutate({ email: s.email, remove: true })}
                    aria-label={`Allow emails to ${s.email} again`}
                  >
                    Allow again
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
