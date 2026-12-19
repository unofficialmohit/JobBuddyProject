'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { keyImportTemplate, parseKeyImport, type ProviderName } from '@jobbuddy/shared';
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
import { Textarea } from '@web/components/ui/textarea';
import { tx } from '@web/i18n';

export type KeyValues = Partial<Record<ProviderName, Record<string, string>>>;

/**
 * "Import" for one group of providers: a JSON template with every key field empty, to copy, fill and paste back.
 * Imported values only fill the form fields; the user still presses Save. Values are never logged or shown in errors.
 */
export function KeyImportDialog({
  providers,
  onImport,
}: {
  providers: readonly ProviderName[];
  onImport: (values: KeyValues) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(() => keyImportTemplate(providers));
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const copy = () => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  const submit = () => {
    const result = parseKeyImport(text, providers);
    if (!result.ok)
      return setError(
        result.error === 'unknown'
          ? tx('keyImport.unknown', { names: result.unknown.join(', ') })
          : tx('keyImport.syntax'),
      );
    if (!result.count) return setError(tx('keyImport.nothing'));
    onImport(result.values);
    toast.success(tx('keyImport.done', { count: result.count }));
    setOpen(false);
    setText(keyImportTemplate(providers));
    setError('');
  };

  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        setOpen(next);
        if (!next) setError('');
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          {tx('keyImport.button')}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{tx('keyImport.title')}</DialogTitle>
          <DialogDescription>{tx('keyImport.help')}</DialogDescription>
        </DialogHeader>
        <Textarea
          aria-label={tx('keyImport.field')}
          value={text}
          onChange={e => {
            setText(e.target.value);
            setError('');
          }}
          rows={14}
          spellCheck={false}
          autoCapitalize="none"
          autoComplete="off"
          className="font-mono text-xs"
        />
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={copy}>
            {copied ? tx('keyImport.copied') : tx('keyImport.copy')}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            {tx('keyImport.cancel')}
          </Button>
          <Button type="button" onClick={submit}>
            {tx('keyImport.submit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
