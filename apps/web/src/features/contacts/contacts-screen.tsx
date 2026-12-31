'use client';

import { Search, Trash2, Upload } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Trans } from 'react-i18next';
import { toast } from 'sonner';
import { contactInputSchema, type ContactImportResult, type ContactView } from '@jobbuddy/shared';
import { EmptyState, ErrorNote, LoadError } from '@web/components/common/empty-state';
import { Field } from '@web/components/common/field';
import { Workspace } from '@web/components/common/workspace';
import { Button } from '@web/components/ui/button';
import { askFirst } from '@web/components/ui/confirm-modal';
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
import { confidenceLabel, contactSourceLabel } from '@web/features/jobs/job-contacts';
import { fieldErrors } from '@web/lib/api';
import { num, plural } from '@web/lib/format';
import { tx } from '@web/i18n';

/** Which example text each add-contact field shows (strings live under placeholders). */
const PLACEHOLDER_KEY = {
  email: 'email',
  name: 'personName',
  role: 'personRole',
  company: 'company',
  domain: 'domain',
} as const;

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
        toast.success(tx('contacts.add.added', { name: c.name ?? c.email }));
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
        placeholder={tx(`placeholders.${PLACEHOLDER_KEY[key]}`)}
        className="h-9"
        value={form[key]}
        onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
      />
    </Field>
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>{tx('contacts.add.open')}</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{tx('contacts.add.title')}</DialogTitle>
            <DialogDescription>{tx('contacts.add.help')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            {field('email', tx('contacts.add.email'), { type: 'email' })}
            {field('company', tx('contacts.add.company'))}
            {field('name', tx('contacts.add.name'), { optional: true })}
            {field('role', tx('contacts.add.role'), { optional: true })}
            {field('domain', tx('contacts.add.website'), { optional: true, hint: tx('contacts.add.websiteHint') })}
          </div>
          <DialogFooter>
            <ErrorNote error={Object.keys(errors).length ? null : add.error} />
            <Button type="submit" disabled={add.isPending}>
              {add.isPending ? tx('contacts.add.adding') : tx('contacts.add.open')}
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
          <Upload /> {tx('contacts.import.open')}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{tx('contacts.import.title')}</DialogTitle>
          <DialogDescription>
            <Trans i18nKey="contacts.import.help" components={{ code: <code /> }} />
          </DialogDescription>
        </DialogHeader>
        {result ? (
          <div className="flex flex-col gap-2 text-sm">
            <p>
              {tx('contacts.import.result', { added: plural(result.added, 'contact'), skipped: num(result.skipped) })}
            </p>
            {result.errors.length ? (
              <ul className="max-h-48 overflow-y-auto text-muted-foreground">
                {result.errors.map(e => (
                  <li key={e.line}>{tx('contacts.import.line', { line: e.line, message: e.message })}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <Input
              type="file"
              accept=".csv,text/csv"
              aria-label={tx('contacts.import.file')}
              className="h-10 py-1.5"
              onChange={e => {
                const file = e.target.files?.[0];
                if (file) void file.text().then(setCsv);
              }}
            />
            <Textarea
              aria-label={tx('contacts.import.paste')}
              placeholder={'email,company,name,role\npriya@acme.com,Acme,Priya Rao,Engineering Manager'}
              rows={8}
              className="font-mono text-[0.8rem]"
              value={csv}
              onChange={e => setCsv(e.target.value)}
            />
          </div>
        )}
        <DialogFooter>
          <ErrorNote error={importCsv.error} />
          {result ? (
            <Button onClick={() => setOpen(false)}>{tx('contacts.import.done')}</Button>
          ) : (
            <Button onClick={() => importCsv.mutate(csv)} disabled={!csv.trim() || importCsv.isPending}>
              {importCsv.isPending ? tx('contacts.import.importing') : tx('contacts.import.submit')}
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

  const deleteButton = (c: ContactView) => {
    const name = c.name ?? c.email;
    const ask = () =>
      askFirst({
        title: tx('ask.deleteContact.title', { name }),
        body: tx('ask.deleteContact.body'),
        answers: [
          {
            label: tx('common.delete'),
            danger: true,
            onPress: () => remove.mutate(c.id, { onSuccess: () => toast.success(tx('contacts.deleted', { name })) }),
          },
        ],
      });
    return (
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={tx('contacts.delete', { name })}
        disabled={remove.isPending}
        onClick={ask}
      >
        <Trash2 />
      </Button>
    );
  };

  return (
    <Workspace
      title={tx('contacts.title')}
      description={tx('contacts.description')}
      tools={
        <>
          <div className="relative max-sm:w-full">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              aria-label={tx('contacts.search')}
              placeholder={tx('contacts.searchHint')}
              className="h-9 w-full pl-8 sm:w-64"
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
            {contacts.hasNextPage ? ` ${tx('contacts.moreBelow')}` : ''}
          </span>
        ) : null
      }
    >
      {contacts.isPending ? (
        <Skeleton className="h-64" />
      ) : contacts.error ? (
        <LoadError query={contacts} />
      ) : !list.length ? (
        <EmptyState title={q ? tx('contacts.noMatch', { q }) : tx('contacts.none')}>
          {q ? null : tx('contacts.noneHelp')}
        </EmptyState>
      ) : (
        <>
          {/* phones: one stacked row per person */}
          <ul className="divide-y rounded-lg border bg-card md:hidden">
            {list.map(c => (
              <li key={c.id} className="flex items-start gap-3 py-3 pr-2 pl-4 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{c.name ?? c.email}</p>
                  <p className="truncate text-muted-foreground">{[c.role, c.company].filter(Boolean).join(' · ')}</p>
                  {c.name ? <p className="truncate text-muted-foreground">{c.email}</p> : null}
                  <p className="text-muted-foreground">
                    {confidenceLabel(c.confidence)} · {contactSourceLabel(c.source)}
                    {c.verified ? `, ${tx('contacts.verified')}` : ''}
                  </p>
                </div>
                {deleteButton(c)}
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
            <table className="w-full min-w-[52rem] text-sm">
              <caption className="sr-only">{tx('contacts.title')}</caption>
              <thead className="text-left text-muted-foreground">
                <tr className="border-b">
                  <th scope="col" className="sticky left-0 bg-card px-4 py-2.5 font-medium">
                    {tx('contacts.colName')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {tx('contacts.colEmail')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {tx('contacts.colCompany')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {tx('contacts.colSure')}
                  </th>
                  <th scope="col">
                    <span className="sr-only">{tx('contacts.colActions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.map(c => (
                  <tr key={c.id} className="border-b last:border-0 hover:bg-muted/50">
                    <th scope="row" className="sticky left-0 bg-card px-4 py-3 text-left font-medium">
                      {c.name ?? <span className="text-muted-foreground">{tx('contacts.noName')}</span>}
                      {c.role ? <span className="block font-normal text-muted-foreground">{c.role}</span> : null}
                    </th>
                    <td className="px-4 py-3 break-all">{c.email}</td>
                    <td className="px-4 py-3">{c.company}</td>
                    <td className="px-4 py-3">
                      {confidenceLabel(c.confidence)}
                      <span className="block text-muted-foreground">
                        {contactSourceLabel(c.source)}
                        {c.verified ? `, ${tx('contacts.verified')}` : ''}
                      </span>
                    </td>
                    <td className="px-2 py-3 text-right">{deleteButton(c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {contacts.hasNextPage ? (
        <Button
          variant="outline"
          className="mt-3"
          onClick={() => void contacts.fetchNextPage()}
          disabled={contacts.isFetchingNextPage}
        >
          {contacts.isFetchingNextPage ? tx('contacts.loading') : tx('contacts.showMore')}
        </Button>
      ) : null}
      <ErrorNote error={remove.error} />
    </Workspace>
  );
}
