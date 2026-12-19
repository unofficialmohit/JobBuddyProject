'use client';

import { X } from 'lucide-react';
import { useId, useState } from 'react';
import { cn } from 'cn';
import { tx } from '@web/i18n';

/** A list of short values: type and press Enter or comma to add; Backspace on empty removes the last. */
export function ChipsInput({
  id,
  value,
  onChange,
  placeholder,
  suggestions = [],
  invalid,
  max = 60,
}: {
  id?: string;
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  suggestions?: string[];
  invalid?: boolean;
  max?: number;
}) {
  const [draft, setDraft] = useState('');
  const listId = useId();

  const add = (raw: string) => {
    const items = raw
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    if (!items.length) return;
    const seen = new Set(value.map(v => v.toLowerCase()));
    const next = [...value];
    for (const item of items) {
      if (!seen.has(item.toLowerCase()) && next.length < max) {
        next.push(item);
        seen.add(item.toLowerCase());
      }
    }
    onChange(next);
    setDraft('');
  };

  const open = suggestions.filter(s => !value.some(v => v.toLowerCase() === s.toLowerCase())).slice(0, 8);

  return (
    <div className="flex flex-col gap-2">
      <div
        className={cn(
          'flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-input bg-card px-2 py-1.5 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/40',
          invalid && 'border-destructive',
        )}
      >
        {value.map(item => (
          <span key={item} className="inline-flex items-center gap-1 rounded-md bg-secondary py-0.5 pr-1 pl-2 text-sm">
            {item}
            <button
              type="button"
              className="rounded p-0.5 text-muted-foreground hover:bg-background hover:text-foreground"
              aria-label={tx('common.remove', { name: item })}
              onClick={() => onChange(value.filter(v => v !== item))}
            >
              <X className="size-3.5" />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          list={open.length ? listId : undefined}
          placeholder={value.length ? '' : placeholder}
          aria-invalid={invalid || undefined}
          className="min-w-[8rem] flex-1 bg-transparent py-0.5 text-sm outline-none placeholder:text-muted-foreground"
          onChange={e => {
            if (e.target.value.endsWith(',')) add(e.target.value);
            else setDraft(e.target.value);
          }}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add(draft);
            } else if (e.key === 'Backspace' && !draft && value.length) {
              onChange(value.slice(0, -1));
            }
          }}
          onBlur={() => add(draft)}
        />
      </div>
      {open.length ? (
        <datalist id={listId}>
          {open.map(s => (
            <option key={s} value={s} />
          ))}
        </datalist>
      ) : null}
    </div>
  );
}
