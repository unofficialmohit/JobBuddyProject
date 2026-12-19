'use client';

import { Search, Trash2, Upload } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { contactInputSchema, type ContactImportResult } from '@jobbuddy/shared';
import { EmptyState, ErrorNote } from '@web/components/common/empty-state';
import { Field } from '@web/components/common/field';
import { Workspace } from '@web/components/common/workspace';
import { Button } from '@web/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@web/components/ui/dialog';
import { Input } from '@web/components/ui/input';
import { Skeleton } from '@web/components/ui/skeleton';
import { Textarea } from '@web/components/ui/textarea';
import { useAddContact, useContacts, useDeleteContact, useImportContacts } from '@web/features/contacts/api';
import { CONFIDENCE_LABEL, SOURCE_LABEL } from '@web/features/jobs/job-contacts';
import { fieldErrors } from '@web/lib/api';
import { num, plural } from '@web/lib/format';

function AddContact() {
  const add = useAddContact();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ email: '', name: '', role: '', company: '', domain: '' });
  const [local, setLocal] = useState<Record<string, string>>({});
  const errors = { ...fieldErrors(add.error), ...local };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const input = Object.fromEntries(
      Object.entries(form)
        .filter(([, v]) => v.trim())
        .map(([k, v]) => [k, v.trim()]),
    );
    const parsed = contactInputSchema.safeParse(input);
    if (!parsed.success) {
      setLocal(Object.fromEntries(parsed.error.issues.map(i => [i.path.join('.'), i.message])));
      return;
    }
    setLocal({});
    add.mutate(parsed.data, {
      onSuccess: c => {
        toast.success(`Added ${c.name ?? c.email}`);
        setOpen(false);
        setForm({ email: '', name: '', role: '', company: '', domain: '' });
      },
    });
  };

  const field = (
    key: keyof typeof form,
    label: string,
    opts: { type?: string; optional?: boolean; hint?: string } = {},
  ) => (
    <Field label={label} htmlFor={`c-${key}`} optional={opts.optional} error={errors[key]} hint={opts.hint}>
      <Input
        id={`c-${key}`}
        type={opts.type ?? 'text'}
        className="h-9"
        value={form[key]}
        onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
      />
    </Field>
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>Add contact</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>Add a contact</DialogTitle>
            <DialogDescription>Someone you know is hiring, or an address from a referral.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            {field('email', 'Email', { type: 'email' })}
            {field('company', 'Company')}
            {field('name', 'Name', { optional: true })}
            {field('role', 'Role', { optional: true })}
            {field('domain', 'Company website', { optional: true, hint: 'e.g. acme.com' })}
          </div>
          <ErrorNote error={Object.keys(errors).length ? null : add.error} />
          <DialogFooter>
            <Button type="submit" disabled={add.isPending}>
              {add.isPending ? 'Adding…' : 'Add contact'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ImportContacts() {
  const importCsv = useImportContacts();
  const [open, setOpen] = useState(false);
  const [csv, setCsv] = useState('');
  const result: ContactImportResult | undefined = importCsv.data;

  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        setOpen(next);
        if (!next) {
          importCsv.reset();
          setCsv('');
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">
          <Upload /> Import CSV
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Import contacts</DialogTitle>
          <DialogDescription>
            A CSV with a header row. Needs <code>email</code> and <code>company</code>; <code>name</code>,{' '}
            <code>role</code> and <code>domain</code> are optional.
          </DialogDescription>
        </DialogHeader>
        {result ? (
          <div className="flex flex-col gap-2 text-sm">
            <p>
              {plural(result.added, 'contact')} added, {num(result.skipped)} already there.
            </p>
            {result.errors.length ? (
              <ul className="max-h-48 overflow-y-auto text-muted-foreground">
                {result.errors.map(e => (
                  <li key={e.line}>
                    Line {e.line}: {e.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <Input
              type="file"
              accept=".csv,text/csv"
              aria-label="CSV file"
              className="h-10 py-1.5"
              onChange={e => {
                const file = e.target.files?.[0];
                if (file) void file.text().then(setCsv);
              }}
            />
            <Textarea
              aria-label="Or paste the CSV"
              placeholder={'email,company,name,role\npriya@acme.com,Acme,Priya Rao,Engineering Manager'}
              rows={8}
              className="font-mono text-[0.8rem]"
              value={csv}
              onChange={e => setCsv(e.target.value)}
            />
          </div>
        )}
        <ErrorNote error={importCsv.error} />
        <DialogFooter>
          {result ? (
            <Button onClick={() => setOpen(false)}>Done</Button>
          ) : (
            <Button onClick={() => importCsv.mutate(csv)} disabled={!csv.trim() || importCsv.isPending}>
              {importCsv.isPending ? 'Importing…' : 'Import'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ContactsScreen() {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const contacts = useContacts(q);
  const remove = useDeleteContact();
  const list = useMemo(() => contacts.data?.pages.flatMap(p => p.contacts) ?? [], [contacts.data]);

  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  return (
    <Workspace
      title="Contacts"
      description="Hiring contacts found for your jobs, and people you added."
      tools={
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              aria-label="Search contacts"
              placeholder="Name, email or company"
              className="h-9 w-64 pl-8"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <ImportContacts />
          <AddContact />
        </>
      }
      scope={
        contacts.data ? (
          <span>
            {plural(list.length, 'contact')}
            {contacts.hasNextPage ? ' shown, more below' : ''}
          </span>
        ) : null
      }
    >
      {contacts.isPending ? (
        <Skeleton className="h-64" />
      ) : contacts.error ? (
        <ErrorNote error={contacts.error} />
      ) : !list.length ? (
        <EmptyState title={q ? `No contacts match “${q}”` : 'No contacts yet'}>
          {q ? null : 'Open a job and choose Find contacts, or add people you know.'}
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[52rem] text-sm">
            <caption className="sr-only">Contacts</caption>
            <thead className="text-left text-muted-foreground">
              <tr className="border-b">
                <th scope="col" className="sticky left-0 bg-card px-4 py-2.5 font-medium">
                  Name
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Email
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Company
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  How sure
                </th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map(c => (
                <tr key={c.id} className="border-b last:border-0 hover:bg-muted/50">
                  <th scope="row" className="sticky left-0 bg-card px-4 py-3 text-left font-medium">
                    {c.name ?? <span className="text-muted-foreground">No name</span>}
                    {c.role ? <span className="block font-normal text-muted-foreground">{c.role}</span> : null}
                  </th>
                  <td className="px-4 py-3 break-all">{c.email}</td>
                  <td className="px-4 py-3">{c.company}</td>
                  <td className="px-4 py-3">
                    {CONFIDENCE_LABEL[c.confidence]}
                    <span className="block text-muted-foreground">
                      {SOURCE_LABEL[c.source]}
                      {c.verified ? ', verified' : ''}
                    </span>
                  </td>
                  <td className="px-2 py-3 text-right">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Delete ${c.name ?? c.email}`}
                      disabled={remove.isPending}
                      onClick={() =>
                        remove.mutate(c.id, { onSuccess: () => toast.success(`Deleted ${c.name ?? c.email}`) })
                      }
                    >
                      <Trash2 />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {contacts.hasNextPage ? (
        <Button
          variant="outline"
          className="mt-3"
          onClick={() => void contacts.fetchNextPage()}
          disabled={contacts.isFetchingNextPage}
        >
          {contacts.isFetchingNextPage ? 'Loading…' : 'Show more'}
        </Button>
      ) : null}
      <ErrorNote error={remove.error} />
    </Workspace>
  );
}
