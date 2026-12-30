import { useState } from 'react';
import { View } from 'react-native';
import { toast } from '@mobile/lib/toast';
import {
  JOB_TYPES,
  SALARY_PERIODS,
  WORK_MODES,
  profileSchema,
  type JobType,
  type Profile,
  type WorkMode,
} from '@jobbuddy/shared';
import { ChipInput, ErrorNote, Section, Select, SwitchRow, TextField, ToggleChips } from '@mobile/components/ui';
import { useProfile, useSaveProfile } from '@mobile/features/account/api';
import { FormFooter, FormSkeleton } from '@mobile/features/settings/forms/FormFooter';
import { gap } from '@mobile/features/settings/forms/styles';
import { tx } from '@mobile/i18n';
import { mergedErrors, toNumber, zodErrors, type FormProps } from '@mobile/lib/form';

const labels = <T extends string>(prefix: string, keys: readonly T[]) =>
  Object.fromEntries(keys.map(k => [k, tx(`${prefix}.${k}`)])) as Record<T, string>;

function Inner({ onDone, submitLabel = tx('common.save'), profile }: FormProps & { profile: Profile | null }) {
  const save = useSaveProfile();
  const [designations, setDesignations] = useState(profile?.designations ?? []);
  const [skills, setSkills] = useState(profile?.skills ?? []);
  const months = profile?.experienceMonths ?? 0;
  const [years, setYears] = useState(String(Math.floor(months / 12)));
  const [extraMonths, setExtraMonths] = useState(String(months % 12));
  const [workModes, setWorkModes] = useState<WorkMode[]>(profile?.workModes ?? ['remote', 'hybrid']);
  const [jobTypes, setJobTypes] = useState<JobType[]>(profile?.jobTypes ?? ['full_time']);
  const [noticeDays, setNoticeDays] = useState(profile?.noticeDays?.toString() ?? '');
  const [cities, setCities] = useState(profile?.cities ?? []);
  const [country, setCountry] = useState((profile?.country ?? 'in').toUpperCase());
  const [relocate, setRelocate] = useState(profile?.relocate ?? false);
  const [salaryMin, setSalaryMin] = useState(profile?.salaryMin?.toString() ?? '');
  const [salaryMax, setSalaryMax] = useState(profile?.salaryMax?.toString() ?? '');
  const [currency, setCurrency] = useState(profile?.salaryCurrency ?? 'INR');
  const [period, setPeriod] = useState<'month' | 'year'>(profile?.salaryPeriod ?? 'year');
  const [name, setName] = useState(profile?.name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [linkedin, setLinkedin] = useState(profile?.links.linkedin ?? '');
  const [github, setGithub] = useState(profile?.links.github ?? '');
  const [portfolio, setPortfolio] = useState(profile?.links.portfolio ?? '');
  const [local, setLocal] = useState<Record<string, string>>({});

  const submit = () => {
    const y = Math.max(0, Number(years) || 0);
    const m = Math.min(11, Math.max(0, Number(extraMonths) || 0));
    const checked = profileSchema.safeParse({
      name,
      phone: phone.trim() || undefined,
      links: { linkedin, github, portfolio },
      designations,
      skills,
      experienceMonths: y * 12 + m,
      country,
      cities,
      workModes,
      salaryMin: toNumber(salaryMin),
      salaryMax: toNumber(salaryMax),
      salaryCurrency: currency,
      salaryPeriod: period,
      jobTypes,
      noticeDays: toNumber(noticeDays),
      relocate,
    });
    setLocal(zodErrors(checked.error));
    if (!checked.success) return toast.error(tx('common.checkFields'));
    save.mutate(checked.data, {
      onSuccess: () => {
        toast.success(tx('profile.saved'));
        onDone?.();
      },
    });
  };

  const e = mergedErrors(local, save.error);
  const num = { keyboardType: 'number-pad' as const };
  return (
    <View style={gap.form}>
      <Section title={tx('profile.looking')} style={{ marginTop: 0 }}>
        <ChipInput
          label={tx('profile.titles')}
          placeholder={tx('placeholders.designation')}
          hint={tx('profile.titlesHint')}
          value={designations}
          onChange={setDesignations}
          error={e.designations}
        />
        <ChipInput
          label={tx('profile.skills')}
          placeholder={tx('placeholders.skill')}
          hint={tx('profile.skillsHint')}
          value={skills}
          onChange={setSkills}
          error={e.skills}
        />
        <View style={gap.row}>
          <View style={gap.cell}>
            <TextField
              label={tx('profile.years')}
              placeholder={tx('placeholders.years')}
              value={years}
              onChangeText={setYears}
              {...num}
              error={e.experienceMonths}
            />
          </View>
          <View style={gap.cell}>
            <TextField
              label={tx('profile.months')}
              placeholder={tx('placeholders.months')}
              value={extraMonths}
              onChangeText={setExtraMonths}
              {...num}
            />
          </View>
        </View>
        <ToggleChips
          label={tx('profile.workMode')}
          options={WORK_MODES}
          labels={labels('workMode', WORK_MODES)}
          value={workModes}
          onChange={setWorkModes}
        />
        <ToggleChips
          label={tx('profile.jobType')}
          options={JOB_TYPES}
          labels={labels('jobType', JOB_TYPES)}
          value={jobTypes}
          onChange={setJobTypes}
        />
        <TextField
          label={tx('profile.notice')}
          placeholder={tx('placeholders.noticeDays')}
          optional
          value={noticeDays}
          onChangeText={setNoticeDays}
          {...num}
          suffix={tx('common.days')}
          error={e.noticeDays}
        />
      </Section>

      <Section title={tx('profile.wherePay')}>
        <ChipInput
          label={tx('profile.cities')}
          placeholder={tx('placeholders.city')}
          hint={tx('profile.citiesHint')}
          value={cities}
          onChange={setCities}
        />
        <View style={gap.row}>
          <View style={gap.cell}>
            <TextField
              label={tx('profile.country')}
              placeholder={tx('placeholders.country')}
              value={country}
              onChangeText={setCountry}
              autoCapitalize="characters"
              maxLength={2}
              error={e.country}
              hint={tx('profile.countryHint')}
            />
          </View>
          <View style={gap.cell}>
            <TextField
              label={tx('profile.currency')}
              placeholder={tx('placeholders.currency')}
              value={currency}
              onChangeText={setCurrency}
              autoCapitalize="characters"
              maxLength={3}
            />
          </View>
        </View>
        <SwitchRow label={tx('profile.relocate')} value={relocate} onChange={setRelocate} />
        <View style={gap.row}>
          <View style={gap.cell}>
            <TextField
              label={tx('profile.minPay')}
              placeholder={tx('placeholders.minPay')}
              optional
              value={salaryMin}
              onChangeText={setSalaryMin}
              {...num}
            />
          </View>
          <View style={gap.cell}>
            <TextField
              label={tx('profile.maxPay')}
              placeholder={tx('placeholders.maxPay')}
              optional
              value={salaryMax}
              onChangeText={setSalaryMax}
              {...num}
              error={e.salaryMax}
            />
          </View>
        </View>
        <Select
          label={tx('profile.per')}
          value={period}
          onChange={setPeriod}
          options={SALARY_PERIODS.map(p => ({ value: p, label: tx(`period.${p}`) }))}
          hint={tx('profile.payHint')}
        />
      </Section>

      <Section title={tx('profile.about')}>
        <TextField
          label={tx('profile.name')}
          placeholder={tx('placeholders.personName')}
          value={name}
          onChangeText={setName}
          autoComplete="name"
          error={e.name}
          hint={tx('profile.nameHint')}
        />
        <TextField
          label={tx('profile.phone')}
          placeholder={tx('placeholders.phone')}
          optional
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          autoComplete="tel"
        />
        <TextField
          label="LinkedIn"
          optional
          value={linkedin}
          onChangeText={setLinkedin}
          placeholder={tx('placeholders.linkedin')}
          keyboardType="url"
          autoCapitalize="none"
          error={e['links.linkedin']}
        />
        <TextField
          label="GitHub"
          optional
          value={github}
          onChangeText={setGithub}
          placeholder={tx('placeholders.github')}
          keyboardType="url"
          autoCapitalize="none"
          error={e['links.github']}
        />
        <TextField
          label={tx('profile.portfolio')}
          optional
          value={portfolio}
          onChangeText={setPortfolio}
          placeholder={tx('placeholders.portfolio')}
          keyboardType="url"
          autoCapitalize="none"
          error={e['links.portfolio']}
        />
      </Section>

      <ErrorNote error={Object.keys(e).length ? null : save.error} />
      <FormFooter label={submitLabel} busy={save.isPending} onSubmit={submit} />
    </View>
  );
}

export function ProfileForm(props: FormProps) {
  const { data, isPending } = useProfile();
  return isPending ? <FormSkeleton /> : <Inner {...props} profile={data ?? null} />;
}
