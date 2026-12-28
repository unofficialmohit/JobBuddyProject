'use client';

import { Button } from '@web/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@web/components/ui/dropdown-menu';
import { useLanguage } from '@web/app/providers';
import { useThemeChoice } from '@web/features/appearance/themes';
import { tx } from '@web/i18n';
import { LANGUAGES, type Language } from '@web/i18n/languages';

/** The language as an icon: the current one in its own letters. */
function LanguageButton() {
  const { language, setLanguage } = useLanguage();
  const current = LANGUAGES.find(l => l.code === language) ?? LANGUAGES[0];
  const label = `${tx('settings.appearance.language')}: ${current.name}`;
  return (
    // not modal: a new language redraws the page while the menu is still closing
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-lg" aria-label={label} title={label}>
          <span
            lang={current.code}
            className="grid h-5.5 min-w-6 place-items-center rounded-[5px] border-[1.5px] border-current px-0.5 text-[0.7rem] leading-none font-semibold"
          >
            {current.mark}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={language} onValueChange={v => setLanguage(v as Language)}>
          {LANGUAGES.map(l => (
            <DropdownMenuRadioItem key={l.code} value={l.code} lang={l.code}>
              {l.name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Light, dark, or like the device; the icon is the current choice. */
function ThemeButton() {
  const { themes, current, setTheme } = useThemeChoice();
  const label = `${tx('settings.appearance.theme')}: ${tx(current.labelKey)}`;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-lg" aria-label={label} title={label}>
          <current.icon className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={current.value} onValueChange={setTheme}>
          {themes.map(({ value, labelKey, icon: Icon }) => (
            <DropdownMenuRadioItem key={value} value={value}>
              <Icon />
              {tx(labelKey)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The two icons for the right side of a header: language and theme. Both apply at once, for this browser. */
export const AppearanceButtons = () => (
  <div className="flex items-center">
    <LanguageButton />
    <ThemeButton />
  </div>
);
