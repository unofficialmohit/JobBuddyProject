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

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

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

function SendingFormInner({ onDone, submitLabel = 'Save', settings }: FormProps & { settings: SettingsView }) {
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
        toast.success('Sending rules saved');
        onDone?.();
      },
    });
  });

  return (
    <form onSubmit={e => void onSubmit(e)} className="flex flex-col gap-6" noValidate>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field
          label="Emails a day"
          htmlFor="daily"
          error={errors.dailyLimit?.message}
          hint="20 or fewer keeps a personal mailbox clear of spam filters."
        >
          <Input
            id="daily"
            type="number"
            min={1}
            max={200}
            className="h-9 w-28"
            {...form.register('dailyLimit', num)}
          />
        </Field>
        <Field
          label="Gap between emails"
          error={errors.maxDelayMinutes?.message ?? errors.minDelayMinutes?.message}
          hint="A random wait in this range, in minutes."
          className="sm:col-span-2"
        >
          <div className="flex items-center gap-2">
            <Input
              aria-label="Shortest gap in minutes"
              type="number"
              min={1}
              className="h-9 w-24"
              {...form.register('minDelayMinutes', num)}
            />
            <span className="text-muted-foreground">to</span>
            <Input
              aria-label="Longest gap in minutes"
              type="number"
              min={1}
              className="h-9 w-24"
              {...form.register('maxDelayMinutes', num)}
            />
            <span className="text-sm text-muted-foreground">minutes</span>
          </div>
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
        <Field label="Send between" error={errors.windowEnd?.message ?? errors.windowStart?.message}>
          <div className="flex items-center gap-2">
            <Input aria-label="Window start" type="time" className="h-9 w-36" {...form.register('windowStart')} />
            <span className="text-muted-foreground">and</span>
            <Input aria-label="Window end" type="time" className="h-9 w-36" {...form.register('windowEnd')} />
          </div>
        </Field>
        <Field label="Time zone" htmlFor="tz">
          <NativeSelect id="tz" className="max-w-sm" {...form.register('timezone')}>
            {zones.map(z => (
              <option key={z} value={z}>
                {z.replaceAll('_', ' ')}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="On these days" error={errors.weekdays?.message} className="sm:col-span-3">
          <Controller
            control={form.control}
            name="weekdays"
            render={({ field }) => (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Sending days">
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
                      {d}
                    </button>
                  );
                })}
              </div>
            )}
          />
        </Field>
      </div>

      <Field
        label="Follow-ups"
        hint="Sent in the same thread if there is no reply. Each one waits this many days after the email before it."
        error={errors.followUps?.message}
      >
        <ol className="flex flex-col gap-2">
          {followUps.fields.map((f, i) => (
            <li key={f.id} className="flex items-center gap-2 text-sm">
              <span className="w-24">Follow-up {i + 1}</span>
              <Input
                aria-label={`Days before follow-up ${i + 1}`}
                type="number"
                min={1}
                max={60}
                className="h-9 w-20"
                {...form.register(`followUps.${i}.days`, num)}
              />
              <span className="text-muted-foreground">days after {i === 0 ? 'the first email' : `follow-up ${i}`}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove follow-up ${i + 1}`}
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
            <Plus /> Add a follow-up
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
                <span className="block text-sm font-medium">Stop follow-ups after a reply</span>
                <span className="block text-sm text-muted-foreground">Recommended. Any reply ends the thread.</span>
              </span>
            </label>
          )}
        />
        <Field
          label="Wait before emailing the same company again"
          error={errors.companyCooldownDays?.message}
          hint="Another person at a company you emailed is skipped for this many days."
        >
          <div className="flex items-center gap-2">
            <Input
              type="number"
              min={0}
              max={365}
              className="h-9 w-24"
              {...form.register('companyCooldownDays', num)}
            />
            <span className="text-sm text-muted-foreground">days</span>
          </div>
        </Field>
      </div>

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
