'use client';

import { useState } from 'react';
import { Button } from '@web/components/ui/button';
import { useLanguage } from '@web/app/providers';
import { AppearanceButtons } from '@web/features/appearance/appearance-buttons';
import { INTRO_COOKIE } from '@web/features/appearance/intro-cookie';
import { useThemeChoice } from '@web/features/appearance/themes';
import { tx } from '@web/i18n';
import { LANGUAGES } from '@web/i18n/languages';

type Choice = { value: string; label: string; icon?: React.ReactNode; lang?: string };

function Choices({
  name,
  options,
  value,
  onChange,
}: {
  name: string;
  options: Choice[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-labelledby="intro-title"
      className={options.length > 5 ? 'grid grid-cols-2 gap-2' : 'grid gap-2'}
    >
      {options.map(o => (
        <label
          key={o.value}
          lang={o.lang}
          className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border bg-card px-4 py-2 text-sm font-medium hover:bg-muted has-checked:border-primary has-checked:bg-accent has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
        >
          <input
            type="radio"
            name={name}
            className="sr-only"
            checked={o.value === value}
            onChange={() => onChange(o.value)}
          />
          {o.icon}
          {o.label}
        </label>
      ))}
    </div>
  );
}

function Intro({ onDone }: { onDone: () => void }) {
  const [page, setPage] = useState<'language' | 'theme'>('language');
  const { language, setLanguage } = useLanguage();
  const { themes, current, setTheme } = useThemeChoice();
  const first = page === 'language';
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 id="intro-title" className="text-2xl font-semibold tracking-[-0.02em]">
          {tx(first ? 'intro.languageTitle' : 'intro.themeTitle')}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{tx('intro.later')}</p>
      </div>
      {first ? (
        <Choices
          name="language"
          options={LANGUAGES.map(l => ({ value: l.code, label: l.name, lang: l.code }))}
          value={language}
          onChange={v => setLanguage(LANGUAGES.find(l => l.code === v)?.code ?? language)}
        />
      ) : (
        <Choices
          name="theme"
          options={themes.map(({ value, labelKey, icon: Icon }) => ({
            value,
            label: tx(labelKey),
            icon: <Icon className="size-5 text-muted-foreground" aria-hidden />,
          }))}
          value={current.value}
          onChange={setTheme}
        />
      )}
      <div className="flex gap-2">
        {first ? null : (
          <Button variant="outline" size="lg" onClick={() => setPage('language')}>
            {tx('intro.back')}
          </Button>
        )}
        <Button size="lg" className="flex-1" onClick={first ? () => setPage('theme') : onDone}>
          {tx(first ? 'intro.next' : 'intro.start')}
        </Button>
      </div>
    </div>
  );
}

const answered = () => typeof document !== 'undefined' && document.cookie.includes(`${INTRO_COOKIE}=`);

/** On the first visit asks for language and theme; after that shows the page with both as icons in the corner. */
export function FirstVisit({ ask, children }: { ask: boolean; children: React.ReactNode }) {
  // the cookie is read again because a new language redraws this from scratch
  const [asking, setAsking] = useState(() => ask && !answered());
  if (asking)
    return (
      <Intro
        onDone={() => {
          document.cookie = `${INTRO_COOKIE}=1; path=/; max-age=31536000; samesite=lax`;
          setAsking(false);
        }}
      />
    );
  return (
    <>
      <div className="absolute top-4 right-4">
        <AppearanceButtons />
      </div>
      {children}
    </>
  );
}
