'use client';

import { Check } from 'lucide-react';
import { useId } from 'react';
import { lookColors, lookOf, type LookColor } from '@jobbuddy/shared/look';
import { cn } from 'cn';
import { Switch } from '@web/components/ui/switch';
import { useThemeChoice } from '@web/features/appearance/themes';
import { useLook } from '@web/features/appearance/use-look';
import { tx } from '@web/i18n';

/** A colour as buttons have it, in the theme on screen. */
function Circle({ color }: { color: LookColor }) {
  const { light, dark } = lookOf(color);
  const style = { '--light': light.fill, '--on-light': light.onFill, '--dark': dark.fill, '--on-dark': dark.onFill };
  return (
    <span
      style={style as React.CSSProperties}
      className="grid size-9 place-items-center rounded-full bg-(--light) text-(--on-light) ring-offset-[3px] ring-offset-background transition-shadow group-has-checked/color:ring-2 group-has-checked/color:ring-primary group-has-focus-visible/color:outline-2 group-has-focus-visible/color:outline-offset-6 group-has-focus-visible/color:outline-ring dark:bg-(--dark) dark:text-(--on-dark)"
    >
      <Check
        aria-hidden
        strokeWidth={3}
        className="size-4.5 scale-50 opacity-0 transition group-has-checked/color:scale-100 group-has-checked/color:opacity-100"
      />
    </span>
  );
}

/** Settings, Theme: light or dark, the site's colour, and black instead of dark grey. All of it applies at once. */
export function ThemeSection() {
  const { themes, current, setTheme } = useThemeChoice();
  const { look, setLook } = useLook();
  const id = useId();
  return (
    <div className="flex max-w-lg flex-col gap-8">
      <fieldset>
        <legend className="mb-3 font-semibold">{tx('look.mode')}</legend>
        <div className="grid grid-cols-3 gap-2">
          {themes.map(({ value, labelKey, icon: Icon }) => (
            <label
              key={value}
              className={cn(
                'glass-control flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-center text-sm font-medium has-focus-visible:ring-3 has-focus-visible:ring-ring/50',
                value === current.value ? 'border-primary text-primary' : 'text-muted-foreground',
              )}
            >
              <input
                type="radio"
                name={`${id}-mode`}
                className="sr-only"
                checked={value === current.value}
                onChange={() => setTheme(value)}
              />
              <Icon className="size-5" aria-hidden />
              {tx(labelKey)}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-3 flex w-full items-baseline justify-between gap-3">
          <span className="font-semibold">{tx('look.color')}</span>
          <span className="text-sm text-muted-foreground">{tx(`look.colors.${look.color}`)}</span>
        </legend>
        <div className="grid grid-cols-6 gap-y-4">
          {lookColors.map(color => (
            <label
              key={color}
              title={tx(`look.colors.${color}`)}
              className="group/color grid cursor-pointer place-items-center"
            >
              <input
                type="radio"
                name={`${id}-color`}
                className="sr-only"
                aria-label={tx(`look.colors.${color}`)}
                checked={color === look.color}
                onChange={() => setLook({ ...look, color })}
              />
              <Circle color={color} />
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex items-start gap-4 border-t pt-5">
        <div className="min-w-0 flex-1 text-sm">
          <label htmlFor={`${id}-black`} className="font-medium">
            {tx('look.black')}
          </label>
          <p id={`${id}-black-help`} className="text-muted-foreground">
            {tx('look.blackHint')}
          </p>
        </div>
        <Switch
          id={`${id}-black`}
          aria-describedby={`${id}-black-help`}
          className="mt-0.5"
          checked={look.black}
          onCheckedChange={black => setLook({ ...look, black })}
        />
      </div>
    </div>
  );
}
