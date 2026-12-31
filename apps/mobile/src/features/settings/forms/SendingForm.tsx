import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Plus, X } from '@mobile/components/ui/icons';
import { toast } from '@mobile/lib/toast';
import { MAX_FOLLOW_UPS, sendingRulesSchema, type SettingsView } from '@jobbuddy/shared';
import {
  Button,
  ErrorNote,
  Field,
  IconButton,
  Select,
  SwitchRow,
  Text,
  TextField,
  ToggleChips,
} from '@mobile/components/ui';
import { useSaveSending, useSettings } from '@mobile/features/account/api';
import { FormFooter, FormSkeleton } from '@mobile/features/settings/forms/FormFooter';
import { gap } from '@mobile/features/settings/forms/styles';
import { tx } from '@mobile/i18n';
import { mergedErrors, zodErrors, type FormProps } from '@mobile/lib/form';

const DAYS = [0, 1, 2, 3, 4, 5, 6] as const;
const COMMON_ZONES = [
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Paris',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'UTC',
];

function zones(saved: string): string[] {
  // Hermes builds without full Intl lack supportedValuesOf: the short list covers most users
  const intl = Intl as { supportedValuesOf?: (key: 'timeZone') => string[] };
  let list = COMMON_ZONES;
  try {
    list = intl.supportedValuesOf?.('timeZone') ?? COMMON_ZONES;
  } catch {
    // keep the short list
  }
  return list.includes(saved) ? list : [saved, ...list];
}

function Inner({ onDone, submitLabel = tx('common.save'), settings }: FormProps & { settings: SettingsView }) {
  const r = settings.sending;
  const save = useSaveSending();
  const zoneList = useMemo(() => zones(r.timezone), [r.timezone]);
  const [daily, setDaily] = useState(String(r.dailyLimit));
  const [minDelay, setMinDelay] = useState(String(r.minDelayMinutes));
  const [maxDelay, setMaxDelay] = useState(String(r.maxDelayMinutes));
  const [windowStart, setWindowStart] = useState(r.windowStart);
  const [windowEnd, setWindowEnd] = useState(r.windowEnd);
  const [timezone, setTimezone] = useState(r.timezone);
  const [weekdays, setWeekdays] = useState<number[]>(r.weekdays);
  const [followUps, setFollowUps] = useState(r.followUps.map(String));
  const [stopOnReply, setStopOnReply] = useState(r.stopOnReply);
  const [warmUp, setWarmUp] = useState(r.warmUp);
  const [cooldown, setCooldown] = useState(String(r.companyCooldownDays));
  const [local, setLocal] = useState<Record<string, string>>({});

  const submit = () => {
    const checked = sendingRulesSchema.safeParse({
      dailyLimit: Number(daily),
      minDelayMinutes: Number(minDelay),
      maxDelayMinutes: Number(maxDelay),
      windowStart: windowStart.trim(),
      windowEnd: windowEnd.trim(),
      weekdays: [...weekdays].sort((a, b) => a - b),
      timezone,
      followUps: followUps.map(Number),
      stopOnReply,
      warmUp,
      companyCooldownDays: Number(cooldown),
    });
    setLocal(zodErrors(checked.error));
    if (!checked.success) return toast.error(tx('common.checkFields'));
    save.mutate(checked.data, {
      onSuccess: () => {
        toast.success(tx('sending.saved'));
        onDone?.();
      },
    });
  };

  const e = mergedErrors(local, save.error);
  const num = { keyboardType: 'number-pad' as const };
  const dayLabels = Object.fromEntries(DAYS.map(d => [d, tx(`weekday.${d}`)])) as Record<number, string>;
  return (
    <View style={gap.form}>
      <TextField
        label={tx('sending.daily')}
        placeholder={tx('placeholders.dailyLimit')}
        value={daily}
        onChangeText={setDaily}
        {...num}
        error={e.dailyLimit}
        hint={tx('sending.dailyHint')}
      />
      <Field label={tx('sending.gap')} hint={tx('sending.gapHint')} error={e.maxDelayMinutes ?? e.minDelayMinutes}>
        <View style={[gap.row, { alignItems: 'center' }]}>
          <View style={gap.cell}>
            <TextField
              accessibilityLabel={tx('sending.gapMin')}
              placeholder={tx('placeholders.gapMin')}
              value={minDelay}
              onChangeText={setMinDelay}
              {...num}
            />
          </View>
          <Text color="textDim">{tx('common.to')}</Text>
          <View style={gap.cell}>
            <TextField
              accessibilityLabel={tx('sending.gapMax')}
              placeholder={tx('placeholders.gapMax')}
              value={maxDelay}
              onChangeText={setMaxDelay}
              {...num}
              suffix={tx('common.min')}
            />
          </View>
        </View>
      </Field>
      <Field label={tx('sending.window')} hint={tx('sending.windowHint')} error={e.windowEnd ?? e.windowStart}>
        <View style={[gap.row, { alignItems: 'center' }]}>
          <View style={gap.cell}>
            <TextField
              accessibilityLabel={tx('sending.windowStart')}
              value={windowStart}
              onChangeText={setWindowStart}
              placeholder="10:00"
              keyboardType="numbers-and-punctuation"
              maxLength={5}
            />
          </View>
          <Text color="textDim">{tx('common.and')}</Text>
          <View style={gap.cell}>
            <TextField
              accessibilityLabel={tx('sending.windowEnd')}
              value={windowEnd}
              onChangeText={setWindowEnd}
              placeholder="17:00"
              keyboardType="numbers-and-punctuation"
              maxLength={5}
            />
          </View>
        </View>
      </Field>
      <Select
        label={tx('sending.timezone')}
        value={timezone}
        onChange={setTimezone}
        options={zoneList.map(z => ({ value: z, label: z.replaceAll('_', ' ') }))}
      />
      <ToggleChips
        label={tx('sending.days')}
        options={DAYS}
        labels={dayLabels}
        value={weekdays}
        onChange={setWeekdays}
        error={e.weekdays}
      />

      <Field label={tx('sending.followUps')} hint={tx('sending.followUpsHint')} error={e.followUps}>
        <View style={{ gap: 8 }}>
          {followUps.map((days, i) => (
            <View key={i} style={[gap.row, { alignItems: 'center' }]}>
              <View style={{ width: 88 }}>
                <TextField
                  accessibilityLabel={tx('sending.followUpDays', { n: i + 1 })}
                  placeholder={tx('placeholders.followUpDays')}
                  value={days}
                  onChangeText={v => setFollowUps(list => list.map((d, j) => (j === i ? v : d)))}
                  {...num}
                  error={e[`followUps.${i}`]}
                />
              </View>
              <Text variant="small" color="textDim" style={gap.cell}>
                {i === 0 ? tx('sending.afterFirst') : tx('sending.afterFollowUp', { n: i })}
              </Text>
              <IconButton
                icon={X}
                label={tx('sending.removeFollowUp', { n: i + 1 })}
                onPress={() => setFollowUps(list => list.filter((_, j) => j !== i))}
              />
            </View>
          ))}
          {followUps.length < MAX_FOLLOW_UPS ? (
            <Button
              variant="outline"
              size="sm"
              icon={Plus}
              label={tx('sending.addFollowUp')}
              onPress={() => setFollowUps(list => [...list, list.length ? '7' : '3'])}
              style={{ alignSelf: 'flex-start' }}
            />
          ) : null}
        </View>
      </Field>
      <SwitchRow
        label={tx('sending.stopOnReply')}
        hint={tx('sending.stopOnReplyHint')}
        value={stopOnReply}
        onChange={setStopOnReply}
      />
      <SwitchRow
        label={tx('addCampaign.warmUp')}
        hint={tx('addCampaign.warmUpHint')}
        value={warmUp}
        onChange={setWarmUp}
      />
      <TextField
        label={tx('sending.cooldown')}
        placeholder={tx('placeholders.cooldownDays')}
        value={cooldown}
        onChangeText={setCooldown}
        {...num}
        suffix={tx('common.days')}
        error={e.companyCooldownDays}
        hint={tx('sending.cooldownHint')}
      />
      <ErrorNote error={Object.keys(e).length ? null : save.error} />
      <FormFooter label={submitLabel} busy={save.isPending} onSubmit={submit} />
    </View>
  );
}

export function SendingForm(props: FormProps) {
  const { data } = useSettings();
  return data ? <Inner {...props} settings={data} /> : <FormSkeleton />;
}
