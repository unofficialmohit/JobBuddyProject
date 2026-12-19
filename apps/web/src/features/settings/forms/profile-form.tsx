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
import { WORK_MODE_LABEL } from '@web/lib/format';

const JOB_TYPE_LABEL: Record<JobType, string> = {
  full_time: 'Full-time',
  contract: 'Contract',
  internship: 'Internship',
  part_time: 'Part-time',
};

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
  labels,
  value,
  onChange,
  name,
}: {
  options: readonly T[];
  labels: Record<T, string>;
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
          {labels[o]}
        </label>
      ))}
    </div>
  );
}

export function ProfileForm({
  profile,
  resume,
  onDone,
  submitLabel = 'Save',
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
        toast.success('Profile saved. Jobs are being rescored.');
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
          Filled in from your resume. Check each field; nothing is saved until you continue.
        </p>
      ) : null}

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-base font-semibold">What you are looking for</legend>
        <Field
          label="Job titles"
          htmlFor="designations"
          className="sm:col-span-2"
          error={errors.designations?.message}
          hint='The titles postings use, e.g. "React Native Developer". Press Enter after each.'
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
                max={15}
              />
            )}
          />
        </Field>
        <Field
          label="Skills"
          htmlFor="skills"
          className="sm:col-span-2"
          error={errors.skills?.message}
          hint="The most important field for matching. List languages, frameworks and tools."
        >
          <Controller
            control={form.control}
            name="skills"
            render={({ field }) => (
              <ChipsInput id="skills" value={field.value ?? []} onChange={field.onChange} invalid={!!errors.skills} />
            )}
          />
        </Field>
        <Field label="Experience" htmlFor="exp-years" error={errors.experienceMonths?.message}>
          <div className="flex items-center gap-2">
            <Input
              id="exp-years"
              type="number"
              inputMode="numeric"
              min={0}
              max={50}
              className="h-9 w-20"
              value={Math.floor(months / 12)}
              onChange={e => setExperience(Number(e.target.value || 0), months % 12)}
            />
            <span className="text-sm text-muted-foreground">years</span>
            <Input
              aria-label="Experience months"
              type="number"
              inputMode="numeric"
              min={0}
              max={11}
              className="h-9 w-20"
              value={months % 12}
              onChange={e => setExperience(Math.floor(months / 12), Number(e.target.value || 0))}
            />
            <span className="text-sm text-muted-foreground">months</span>
          </div>
        </Field>
        <Field label="Notice period" htmlFor="notice" optional error={errors.noticeDays?.message}>
          <div className="flex items-center gap-2">
            <Input
              id="notice"
              type="number"
              inputMode="numeric"
              min={0}
              className="h-9 w-24"
              {...form.register('noticeDays', optionalNumber)}
            />
            <span className="text-sm text-muted-foreground">days</span>
          </div>
        </Field>
        <Field label="Work mode" error={errors.workModes?.message}>
          <Controller
            control={form.control}
            name="workModes"
            render={({ field }) => (
              <Toggles
                name="Work mode"
                options={WORK_MODES}
                labels={WORK_MODE_LABEL}
                value={field.value ?? []}
                onChange={field.onChange}
              />
            )}
          />
        </Field>
        <Field label="Job type" error={errors.jobTypes?.message}>
          <Controller
            control={form.control}
            name="jobTypes"
            render={({ field }) => (
              <Toggles
                name="Job type"
                options={JOB_TYPES}
                labels={JOB_TYPE_LABEL}
                value={field.value ?? []}
                onChange={field.onChange}
              />
            )}
          />
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-base font-semibold">Where and pay</legend>
        <Field
          label="Cities"
          htmlFor="cities"
          optional
          hint="For on-site and hybrid jobs. Remote jobs match anywhere you can work."
          className="sm:col-span-2"
        >
          <Controller
            control={form.control}
            name="cities"
            render={({ field }) => (
              <ChipsInput id="cities" value={field.value ?? []} onChange={field.onChange} max={20} />
            )}
          />
        </Field>
        <Field label="Country" htmlFor="country" error={errors.country?.message} hint="Two letters, e.g. IN.">
          <Input id="country" maxLength={2} className="h-9 w-20 uppercase" {...form.register('country')} />
        </Field>
        <Field label="Open to relocating">
          <Controller
            control={form.control}
            name="relocate"
            render={({ field }) => (
              <label className="flex h-9 items-center gap-3 text-sm">
                <Switch checked={!!field.value} onCheckedChange={field.onChange} />
                {field.value ? 'Yes' : 'No'}
              </label>
            )}
          />
        </Field>
        <Field
          label="Expected pay"
          optional
          className="sm:col-span-2"
          error={errors.salaryMax?.message ?? errors.salaryMin?.message}
          hint="Jobs that state pay below your minimum score lower. Postings without pay are not penalised."
        >
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label="Minimum pay"
              type="number"
              inputMode="numeric"
              min={0}
              placeholder="Min"
              className="h-9 w-32"
              {...form.register('salaryMin', optionalNumber)}
            />
            <span className="text-muted-foreground">to</span>
            <Input
              aria-label="Maximum pay"
              type="number"
              inputMode="numeric"
              min={0}
              placeholder="Max"
              className="h-9 w-32"
              {...form.register('salaryMax', optionalNumber)}
            />
            <Input
              aria-label="Currency"
              maxLength={3}
              className="h-9 w-20 uppercase"
              {...form.register('salaryCurrency')}
            />
            <NativeSelect aria-label="Per" className="w-32" {...form.register('salaryPeriod')}>
              <option value="year">a year</option>
              <option value="month">a month</option>
            </NativeSelect>
          </div>
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-base font-semibold">About you</legend>
        <p className="-mt-2 text-sm text-muted-foreground sm:col-span-2">Used in your email signature.</p>
        <Field label="Name" htmlFor="name" error={errors.name?.message}>
          <Input id="name" autoComplete="name" className="h-9" {...form.register('name')} />
        </Field>
        <Field label="Phone" htmlFor="phone" optional error={errors.phone?.message}>
          <Input id="phone" type="tel" autoComplete="tel" className="h-9" {...form.register('phone')} />
        </Field>
        <Field label="LinkedIn" htmlFor="linkedin" optional error={errors.links?.linkedin?.message}>
          <Input id="linkedin" type="url" placeholder="https://" className="h-9" {...form.register('links.linkedin')} />
        </Field>
        <Field label="GitHub" htmlFor="github" optional error={errors.links?.github?.message}>
          <Input id="github" type="url" placeholder="https://" className="h-9" {...form.register('links.github')} />
        </Field>
        <Field label="Portfolio" htmlFor="portfolio" optional error={errors.links?.portfolio?.message}>
          <Input
            id="portfolio"
            type="url"
            placeholder="https://"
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
