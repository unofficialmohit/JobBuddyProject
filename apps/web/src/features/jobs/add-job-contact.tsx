'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { contactInputSchema } from '@jobbuddy/shared';
import { Field } from '@web/components/common/field';
import { Button } from '@web/components/ui/button';
import { Input } from '@web/components/ui/input';
import { useAddContact } from '@web/features/contacts/api';
import { tx } from '@web/i18n';
import { fieldErrors } from '@web/lib/api';

/** Type an address yourself, for when the search finds none or no email finder key is set. */
export function AddJobContact({ company, onDone }: { company: string; onDone: () => void }) {
  const add = useAddContact();
  const [form, setForm] = useState({ email: '', name: '', role: '' });
  const [local, setLocal] = useState<Record<string, string>>({});
  const errors = { ...fieldErrors(add.error), ...local };
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(f => ({ ...f, [k]: e.target.value }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const checked = contactInputSchema.safeParse({
      email: form.email.trim(),
      name: form.name.trim() || undefined,
      role: form.role.trim() || undefined,
      company,
    });
    if (!checked.success) {
      setLocal(Object.fromEntries(checked.error.issues.map(i => [String(i.path[0]), i.message])));
      return;
    }
    setLocal({});
    add.mutate(checked.data, {
      onSuccess: () => {
        toast.success(tx('jobs.contacts.added'));
        onDone();
      },
    });
  };

  return (
    <form onSubmit={submit} className="grid gap-4 rounded-lg border bg-card p-4">
      <p className="text-sm font-medium">{tx('jobs.contacts.addTitle')}</p>
      <Field label={tx('jobs.contacts.email')} htmlFor="contact-email" error={errors.email}>
        <Input
          id="contact-email"
          type="email"
          autoComplete="off"
          autoFocus
          placeholder={tx('placeholders.email')}
          value={form.email}
          onChange={set('email')}
          aria-invalid={!!errors.email}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={tx('jobs.contacts.name')} htmlFor="contact-name" optional error={errors.name}>
          <Input
            placeholder={tx('placeholders.personName')}
            id="contact-name"
            value={form.name}
            onChange={set('name')}
          />
        </Field>
        <Field label={tx('jobs.contacts.role')} htmlFor="contact-role" optional error={errors.role}>
          <Input
            placeholder={tx('placeholders.personRole')}
            id="contact-role"
            value={form.role}
            onChange={set('role')}
          />
        </Field>
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={add.isPending}>
          {add.isPending ? tx('jobs.contacts.saving') : tx('jobs.contacts.save')}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          {tx('jobs.contacts.cancel')}
        </Button>
      </div>
    </form>
  );
}
