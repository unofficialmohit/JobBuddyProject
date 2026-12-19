'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { Controller, useForm, useWatch, type FieldPath } from 'react-hook-form';
import { toast } from 'sonner';
import {
  JOB_TYPES,
  WORK_MODES,
  profileSchema,
  type JobType,
  type Profile,
  type ProfileInput,
  type ResumeData,
} from '@jobbuddy/shared';
import { ChipsInput } from '@web/components/common/chips-input';
import { ErrorNote } from '@web/components/common/empty-state';
import { Field } from '@web/components/common/field';
import { NativeSelect } from '@web/components/common/native-select';
import { Checkbox } from '@web/components/ui/checkbox';
import { Input } from '@web/components/ui/input';
import { Switch } from '@web/components/ui/switch';
import { useSaveProfile } from '@web/features/account/api';
import { FormActions, type FormProps } from '@web/features/settings/forms/form-actions';
import { fieldErrors } from '@web/lib/api';
import { workModeLabel } from '@web/lib/format';
import { tx } from '@web/i18n';

const jobTypeLabel = (type: JobType) => tx(`settings.profile.jobType.${type}`);

const optionalNumber = { setValueAs: (v: unknown) => (v === '' || v == null ? null : Number(v)) };

/** Saved profile first; for a new profile, what the resume says. */
function defaultsFrom(profile: Profile | null | undefined, resume: ResumeData | null | undefined): ProfileInput {
  if (profile) return profile;
  return {
    name: resume?.name ?? '',
    phone: resume?.phone || undefined,
    links: {
      linkedin: resume?.links.linkedin || undefined,
      github: resume?.links.github || undefined,
      portfolio: resume?.links.portfolio || undefined,
    },
    designations: resume?.designations ?? [],
    skills: resume?.skills ?? [],
    experienceMonths: resume?.experienceMonths ?? 0,
    country: 'in',
    cities: resume?.cities ?? [],
    workModes: ['remote', 'hybrid'],
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: 'INR',
    salaryPeriod: 'year',
    jobTypes: ['full_time'],
    noticeDays: null,
    relocate: false,
  };
}

function Toggles<T extends string>({
  options,
  label,
  value,
  onChange,
  name,
}: {
  options: readonly T[];
  label: (option: T) => string;
  value: T[];
  onChange: (next: T[]) => void;
  name: string;
}) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2" role="group" aria-label={name}>
      {options.map(o => (
        <label key={o} className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={value.includes(o)}
            onCheckedChange={on => onChange(on ? [...value, o] : value.filter(v => v !== o))}
          />
          {label(o)}
        </label>
      ))}
    </div>
  );
}

export function ProfileForm({
  profile,
  resume,
  onDone,
  submitLabel = tx('common.save'),
}: FormProps & { profile: Profile | null | undefined; resume?: ResumeData | null }) {
  const save = useSaveProfile();
  const form = useForm<ProfileInput, unknown, Profile>({
    resolver: zodResolver(profileSchema),
    defaultValues: defaultsFrom(profile, resume),
  });
  const { errors } = form.formState;
  const months = useWatch({ control: form.control, name: 'experienceMonths' }) ?? 0;

  // the API checks too; show its field messages where the field is
  useEffect(() => {
    for (const [path, message] of Object.entries(fieldErrors(save.error))) {
      form.setError(path as FieldPath<ProfileInput>, { message });
    }
  }, [save.error, form]);

  const onSubmit = form.handleSubmit(values =>
    save.mutate(values, {
      onSuccess: () => {
        toast.success(tx('settings.profile.saved'));
        onDone?.();
      },
    }),
  );

  const setExperience = (years: number, rest: number) =>
    form.setValue('experienceMonths', Math.max(0, years) * 12 + Math.max(0, Math.min(11, rest)), {
      shouldDirty: true,
    });

  return (
    <form onSubmit={e => void onSubmit(e)} className="flex flex-col gap-8" noValidate>
      {resume && !profile ? (
        <p className="rounded-lg bg-accent px-4 py-3 text-sm text-accent-foreground">
          {tx('settings.profile.fromResume')}
        </p>
      ) : null}

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-base font-semibold">{tx('settings.profile.lookingFor')}</legend>
        <Field
          label={tx('settings.profile.titles')}
          htmlFor="designations"
          className="sm:col-span-2"
          error={errors.designations?.message}
          hint={tx('settings.profile.titlesHint')}
        >
          <Controller
            control={form.control}
            name="designations"
            render={({ field }) => (
              <ChipsInput
                id="designations"
                value={field.value ?? []}
                onChange={field.onChange}
                invalid={!!errors.designations}
                placeholder={tx('placeholders.designation')}
                max={15}
              />
            )}
          />
        </Field>
        <Field
          label={tx('settings.profile.skills')}
          htmlFor="skills"
          className="sm:col-span-2"
          error={errors.skills?.message}
          hint={tx('settings.profile.skillsHint')}
        >
          <Controller
            control={form.control}
            name="skills"
            render={({ field }) => (
              <ChipsInput
                id="skills"
                value={field.value ?? []}
                onChange={field.onChange}
                invalid={!!errors.skills}
                placeholder={tx('placeholders.skill')}
              />
            )}
          />
        </Field>
        <Field label={tx('settings.profile.experience')} htmlFor="exp-years" error={errors.experienceMonths?.message}>
          <div className="flex items-center gap-2">
            <Input
              placeholder={tx('placeholders.years')}
              id="exp-years"
              type="number"
              inputMode="numeric"
              min={0}
              max={50}
              className="h-9 w-20"
              value={Math.floor(months / 12)}
              onChange={e => setExperience(Number(e.target.value || 0), months % 12)}
            />
            <span className="text-sm text-muted-foreground">{tx('settings.profile.years')}</span>
            <Input
              placeholder={tx('placeholders.months')}
              aria-label={tx('settings.profile.experienceMonths')}
              type="number"
              inputMode="numeric"
              min={0}
              max={11}
              className="h-9 w-20"
              value={months % 12}
              onChange={e => setExperience(Math.floor(months / 12), Number(e.target.value || 0))}
            />
            <span className="text-sm text-muted-foreground">{tx('settings.profile.months')}</span>
          </div>
        </Field>
        <Field label={tx('settings.profile.notice')} htmlFor="notice" optional error={errors.noticeDays?.message}>
          <div className="flex items-center gap-2">
            <Input
              placeholder={tx('placeholders.noticeDays')}
              id="notice"
              type="number"
              inputMode="numeric"
              min={0}
              className="h-9 w-24"
              {...form.register('noticeDays', optionalNumber)}
            />
            <span className="text-sm text-muted-foreground">{tx('settings.profile.days')}</span>
          </div>
        </Field>
        <Field label={tx('settings.profile.workMode')} error={errors.workModes?.message}>
          <Controller
            control={form.control}
            name="workModes"
            render={({ field }) => (
              <Toggles
                name={tx('settings.profile.workMode')}
                options={WORK_MODES}
                label={workModeLabel}
                value={field.value ?? []}
                onChange={field.onChange}
              />
            )}
          />
        </Field>
        <Field label={tx('settings.profile.jobTypeField')} error={errors.jobTypes?.message}>
          <Controller
            control={form.control}
            name="jobTypes"
            render={({ field }) => (
              <Toggles
                name={tx('settings.profile.jobTypeField')}
                options={JOB_TYPES}
                label={jobTypeLabel}
                value={field.value ?? []}
                onChange={field.onChange}
              />
            )}
          />
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-base font-semibold">{tx('settings.profile.wherePay')}</legend>
        <Field
          label={tx('settings.profile.cities')}
          htmlFor="cities"
          optional
          hint={tx('settings.profile.citiesHint')}
          className="sm:col-span-2"
        >
          <Controller
            control={form.control}
            name="cities"
            render={({ field }) => (
              <ChipsInput
                id="cities"
                value={field.value ?? []}
                onChange={field.onChange}
                max={20}
                placeholder={tx('placeholders.city')}
              />
            )}
          />
        </Field>
        <Field
          label={tx('settings.profile.country')}
          htmlFor="country"
          error={errors.country?.message}
          hint={tx('settings.profile.countryHint')}
        >
          <Input
            placeholder={tx('placeholders.country')}
            id="country"
            maxLength={2}
            className="h-9 w-20 uppercase"
            {...form.register('country')}
          />
        </Field>
        <Field label={tx('settings.profile.relocate')}>
          <Controller
            control={form.control}
            name="relocate"
            render={({ field }) => (
              <label className="flex h-9 items-center gap-3 text-sm">
                <Switch checked={!!field.value} onCheckedChange={field.onChange} />
                {field.value ? tx('settings.profile.yes') : tx('settings.profile.no')}
              </label>
            )}
          />
        </Field>
        <Field
          label={tx('settings.profile.pay')}
          optional
          className="sm:col-span-2"
          error={errors.salaryMax?.message ?? errors.salaryMin?.message}
          hint={tx('settings.profile.payHint')}
        >
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label={tx('settings.profile.minPay')}
              type="number"
              inputMode="numeric"
              min={0}
              placeholder={tx('settings.profile.min')}
              className="h-9 w-32"
              {...form.register('salaryMin', optionalNumber)}
            />
            <span className="text-muted-foreground">{tx('settings.profile.to')}</span>
            <Input
              aria-label={tx('settings.profile.maxPay')}
              type="number"
              inputMode="numeric"
              min={0}
              placeholder={tx('settings.profile.max')}
              className="h-9 w-32"
              {...form.register('salaryMax', optionalNumber)}
            />
            <Input
              placeholder={tx('placeholders.currency')}
              aria-label={tx('settings.profile.currency')}
              maxLength={3}
              className="h-9 w-20 uppercase"
              {...form.register('salaryCurrency')}
            />
            <NativeSelect aria-label={tx('settings.profile.per')} className="w-32" {...form.register('salaryPeriod')}>
              <option value="year">{tx('settings.profile.aYear')}</option>
              <option value="month">{tx('settings.profile.aMonth')}</option>
            </NativeSelect>
          </div>
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-base font-semibold">{tx('settings.profile.aboutYou')}</legend>
        <p className="-mt-2 text-sm text-muted-foreground sm:col-span-2">{tx('settings.profile.signatureNote')}</p>
        <Field label={tx('settings.profile.name')} htmlFor="name" error={errors.name?.message}>
          <Input
            placeholder={tx('placeholders.personName')}
            id="name"
            autoComplete="name"
            className="h-9"
            {...form.register('name')}
          />
        </Field>
        <Field label={tx('settings.profile.phone')} htmlFor="phone" optional error={errors.phone?.message}>
          <Input
            placeholder={tx('placeholders.phone')}
            id="phone"
            type="tel"
            autoComplete="tel"
            className="h-9"
            {...form.register('phone')}
          />
        </Field>
        <Field label="LinkedIn" htmlFor="linkedin" optional error={errors.links?.linkedin?.message}>
          <Input
            id="linkedin"
            type="url"
            placeholder={tx('placeholders.linkedin')}
            className="h-9"
            {...form.register('links.linkedin')}
          />
        </Field>
        <Field label="GitHub" htmlFor="github" optional error={errors.links?.github?.message}>
          <Input
            id="github"
            type="url"
            placeholder={tx('placeholders.github')}
            className="h-9"
            {...form.register('links.github')}
          />
        </Field>
        <Field
          label={tx('settings.profile.portfolio')}
          htmlFor="portfolio"
          optional
          error={errors.links?.portfolio?.message}
        >
          <Input
            id="portfolio"
            type="url"
            placeholder={tx('placeholders.portfolio')}
            className="h-9"
            {...form.register('links.portfolio')}
          />
        </Field>
      </fieldset>

      <ErrorNote error={Object.keys(fieldErrors(save.error)).length ? null : save.error} />
      <FormActions busy={save.isPending} label={submitLabel} />
    </form>
  );
}
