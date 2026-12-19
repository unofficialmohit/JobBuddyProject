'use client';

import { Plus, X } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { Controller, useFieldArray, useForm, type FieldPath } from 'react-hook-form';
import { toast } from 'sonner';
import {
  MAX_FOLLOW_UPS,
  sendingRulesSchema,
  type SendingRules,
  type SendingRulesInput,
  type SettingsView,
} from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import { Field } from '@web/components/common/field';
import { NativeSelect } from '@web/components/common/native-select';
import { Button } from '@web/components/ui/button';
import { Input } from '@web/components/ui/input';
import { Switch } from '@web/components/ui/switch';
import { useSaveSending, useSettings } from '@web/features/account/api';
import { FormActions, FormSkeleton, type FormProps } from '@web/features/settings/forms/form-actions';
import { fieldErrors } from '@web/lib/api';
import { tx } from '@web/i18n';

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

/** The form edits follow-up gaps as rows ({ days }), which useFieldArray needs; the API takes plain numbers. */
type FormValues = Omit<SendingRules, 'followUps'> & { followUps: { days: number }[] };

/** The shared schema's error path, in this form's field names (followUps.1 → followUps.1.days). */
const formPath = (path: string) => (/^followUps\.\d+$/.test(path) ? `${path}.days` : path) as FieldPath<FormValues>;

const num = { valueAsNumber: true } as const;

function timezones(): string[] {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return ['Asia/Kolkata', 'UTC'];
  }
}

function SendingFormInner({
  onDone,
  submitLabel = tx('common.save'),
  settings,
}: FormProps & { settings: SettingsView }) {
  const save = useSaveSending();
  const rules: SendingRules = settings.sending;
  // browsers name some zones differently (Asia/Kolkata vs Asia/Calcutta): keep the saved one selectable
  const zones = useMemo(() => {
    const list = timezones();
    return list.includes(rules.timezone) ? list : [rules.timezone, ...list].sort();
  }, [rules.timezone]);

  const form = useForm<FormValues>({
    defaultValues: {
      ...rules,
      followUps: rules.followUps.map(days => ({ days })),
    },
  });
  const followUps = useFieldArray({ control: form.control, name: 'followUps' });
  const { errors } = form.formState;

  useEffect(() => {
    for (const [path, message] of Object.entries(fieldErrors(save.error))) form.setError(formPath(path), { message });
  }, [save.error, form]);

  const onSubmit = form.handleSubmit(values => {
    const input: SendingRulesInput = { ...values, followUps: values.followUps.map(f => f.days) };
    const checked = sendingRulesSchema.safeParse(input);
    if (!checked.success) {
      for (const issue of checked.error.issues)
        form.setError(formPath(issue.path.join('.')), { message: issue.message });
      return;
    }
    save.mutate(checked.data, {
      onSuccess: () => {
        toast.success(tx('settings.sending.saved'));
        onDone?.();
      },
    });
  });

  return (
    <form onSubmit={e => void onSubmit(e)} className="flex flex-col gap-6" noValidate>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field
          label={tx('settings.sending.daily')}
          htmlFor="daily"
          error={errors.dailyLimit?.message}
          hint={tx('settings.sending.dailyHint')}
        >
          <Input
            placeholder={tx('placeholders.dailyLimit')}
            id="daily"
            type="number"
            min={1}
            max={200}
            className="h-9 w-28"
            {...form.register('dailyLimit', num)}
          />
        </Field>
        <Field
          label={tx('settings.sending.gap')}
          error={errors.maxDelayMinutes?.message ?? errors.minDelayMinutes?.message}
          hint={tx('settings.sending.gapHint')}
          className="sm:col-span-2"
        >
          <div className="flex items-center gap-2">
            <Input
              placeholder={tx('placeholders.gapMin')}
              aria-label={tx('settings.sending.shortest')}
              type="number"
              min={1}
              className="h-9 w-24"
              {...form.register('minDelayMinutes', num)}
            />
            <span className="text-muted-foreground">{tx('settings.profile.to')}</span>
            <Input
              placeholder={tx('placeholders.gapMax')}
              aria-label={tx('settings.sending.longest')}
              type="number"
              min={1}
              className="h-9 w-24"
              {...form.register('maxDelayMinutes', num)}
            />
            <span className="text-sm text-muted-foreground">{tx('settings.sending.minutes')}</span>
          </div>
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
        <Field label={tx('settings.sending.between')} error={errors.windowEnd?.message ?? errors.windowStart?.message}>
          <div className="flex items-center gap-2">
            <Input
              aria-label={tx('settings.sending.windowStart')}
              type="time"
              className="h-9 w-36"
              {...form.register('windowStart')}
            />
            <span className="text-muted-foreground">{tx('settings.sending.and')}</span>
            <Input
              aria-label={tx('settings.sending.windowEnd')}
              type="time"
              className="h-9 w-36"
              {...form.register('windowEnd')}
            />
          </div>
        </Field>
        <Field label={tx('settings.sending.timeZone')} htmlFor="tz">
          <NativeSelect id="tz" className="max-w-sm" {...form.register('timezone')}>
            {zones.map(z => (
              <option key={z} value={z}>
                {z.replaceAll('_', ' ')}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={tx('settings.sending.days')} error={errors.weekdays?.message} className="sm:col-span-3">
          <Controller
            control={form.control}
            name="weekdays"
            render={({ field }) => (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={tx('settings.sending.daysLabel')}>
                {WEEKDAYS.map((d, i) => {
                  const on = field.value.includes(i);
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        field.onChange(
                          on ? field.value.filter(v => v !== i) : [...field.value, i].sort((a, b) => a - b),
                        )
                      }
                      className="h-8 w-12 rounded-md border text-sm aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                    >
                      {tx(`settings.sending.weekday.${d}`)}
                    </button>
                  );
                })}
              </div>
            )}
          />
        </Field>
      </div>

      <Field
        label={tx('settings.sending.followUps')}
        hint={tx('settings.sending.followUpsHint')}
        error={errors.followUps?.message}
      >
        <ol className="flex flex-col gap-2">
          {followUps.fields.map((f, i) => (
            <li key={f.id} className="flex items-center gap-2 text-sm">
              <span className="w-24">{tx('outreach.followUpN', { n: i + 1 })}</span>
              <Input
                placeholder={tx('placeholders.followUpDays')}
                aria-label={tx('settings.sending.daysBefore', { n: i + 1 })}
                type="number"
                min={1}
                max={60}
                className="h-9 w-20"
                {...form.register(`followUps.${i}.days`, num)}
              />
              <span className="text-muted-foreground">
                {i === 0 ? tx('settings.sending.afterFirst') : tx('settings.sending.afterFollowUp', { n: i })}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={tx('outreach.form.removeFollowUp', { n: i + 1 })}
                onClick={() => followUps.remove(i)}
              >
                <X />
              </Button>
              {errors.followUps?.[i]?.days ? (
                <span className="text-destructive">{errors.followUps[i].days.message}</span>
              ) : null}
            </li>
          ))}
        </ol>
        {followUps.fields.length < MAX_FOLLOW_UPS ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-1 self-start"
            onClick={() => followUps.append({ days: followUps.fields.length ? 7 : 3 })}
          >
            <Plus /> {tx('outreach.form.addFollowUp')}
          </Button>
        ) : null}
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Controller
          control={form.control}
          name="stopOnReply"
          render={({ field }) => (
            <label className="flex items-start gap-3">
              <Switch checked={field.value} onCheckedChange={field.onChange} className="mt-0.5" />
              <span>
                <span className="block text-sm font-medium">{tx('settings.sending.stopOnReply')}</span>
                <span className="block text-sm text-muted-foreground">{tx('settings.sending.stopHint')}</span>
              </span>
            </label>
          )}
        />
        <Field
          label={tx('settings.sending.cooldown')}
          error={errors.companyCooldownDays?.message}
          hint={tx('settings.sending.cooldownHint')}
        >
          <div className="flex items-center gap-2">
            <Input
              placeholder={tx('placeholders.cooldownDays')}
              type="number"
              min={0}
              max={365}
              className="h-9 w-24"
              {...form.register('companyCooldownDays', num)}
            />
            <span className="text-sm text-muted-foreground">{tx('settings.profile.days')}</span>
          </div>
        </Field>
      </div>

      <Controller
        control={form.control}
        name="warmUp"
        render={({ field }) => (
          <label className="flex items-start gap-3">
            <Switch checked={field.value} onCheckedChange={field.onChange} className="mt-0.5" />
            <span>
              <span className="block text-sm font-medium">{tx('settings.sending.warmUp')}</span>
              <span className="block text-sm text-muted-foreground">{tx('settings.sending.warmUpHint')}</span>
            </span>
          </label>
        )}
      />

      <ErrorNote error={Object.keys(fieldErrors(save.error)).length ? null : save.error} />
      <FormActions busy={save.isPending} label={submitLabel} />
    </form>
  );
}

/** Waits for the saved settings, so the form starts from them. */
export function SendingForm(props: FormProps) {
  const { data: settings } = useSettings();
  return settings ? <SendingFormInner {...props} settings={settings} /> : <FormSkeleton />;
}
