import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { OnboardingStatus } from '@jobbuddy/shared';
import { Button, ListSkeleton, Screen, Text } from '@mobile/components/ui';
import { logout, useMe } from '@mobile/features/account/api';
import { AiForm } from '@mobile/features/settings/forms/AiForm';
import { FormBackContext } from '@mobile/features/settings/forms/FormFooter';
import { ProfileForm } from '@mobile/features/settings/forms/ProfileForm';
import { ProvidersForm } from '@mobile/features/settings/forms/ProvidersForm';
import { ResumeForm } from '@mobile/features/settings/forms/ResumeForm';
import { SendingForm } from '@mobile/features/settings/forms/SendingForm';
import { SmtpForm } from '@mobile/features/settings/forms/SmtpForm';
import { tx } from '@mobile/i18n';
import type { SettingsFormKey } from '@mobile/navigation/types';
import { radius, spacing, useTheme } from '@mobile/theme';

const STEPS: SettingsFormKey[] = ['ai', 'resume', 'profile', 'smtp', 'sending', 'keys'];
const done = (key: SettingsFormKey, s: OnboardingStatus) => (key === 'keys' ? s.complete : s[key]);

/**
 * The first-run wizard. The navigator shows it until /me reports onboarding complete, so finishing the last
 * required step moves the app on by itself.
 */
export function SetupScreen() {
  const { colors } = useTheme();
  const { data } = useMe();
  const [chosen, setChosen] = useState<SettingsFormKey | null>(null);
  if (!data)
    return (
      <Screen>
        <ListSkeleton />
      </Screen>
    );

  const status = data.onboarding;
  const firstOpen = STEPS.find(k => !done(k, status)) ?? 'keys';
  // pin the step that opened, so a save that completes it does not skip the user past the next one
  if (chosen === null) setChosen(firstOpen);
  const step = chosen ?? firstOpen;
  const index = STEPS.indexOf(step);
  const next = () => setChosen(STEPS[index + 1] ?? 'keys');
  const formProps = { onDone: next, submitLabel: tx('setup.next') };
  // Back sits on the same row as the form's submit button
  const previous = STEPS[index - 1];
  const back = previous ? { label: tx('setup.back'), onPress: () => setChosen(previous) } : null;

  return (
    <Screen preset="form">
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text variant="caption" color="textDim">
            {tx('setup.stepOf', { n: index + 1, total: STEPS.length })}
          </Text>
          <Text variant="title" accessibilityRole="header">
            {tx(`setup.steps.${step}.title`)}
          </Text>
        </View>
        <Button variant="ghost" size="sm" label={tx('auth.logout')} onPress={() => void logout()} />
      </View>
      <View
        style={styles.bar}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: STEPS.length, now: index + 1 }}
      >
        {STEPS.map((k, i) => (
          <View
            key={k}
            style={[styles.seg, { backgroundColor: i <= index || done(k, status) ? colors.primary : colors.muted }]}
          />
        ))}
      </View>
      <Text color="textDim" style={styles.intro}>
        {tx(`setup.steps.${step}.intro`)}
      </Text>
      <FormBackContext.Provider value={back}>
        {step === 'ai' ? <AiForm {...formProps} skippable /> : null}
        {step === 'resume' ? <ResumeForm {...formProps} /> : null}
        {step === 'profile' ? <ProfileForm {...formProps} /> : null}
        {step === 'smtp' ? <SmtpForm {...formProps} /> : null}
        {step === 'sending' ? <SendingForm {...formProps} /> : null}
        {step === 'keys' ? <ProvidersForm submitLabel={tx('setup.finish')} skippable /> : null}
      </FormBackContext.Provider>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, paddingTop: spacing.md },
  flex: { flex: 1, gap: 2 },
  bar: { flexDirection: 'row', gap: 4, marginTop: spacing.md },
  seg: { flex: 1, height: 4, borderRadius: radius.pill },
  intro: { marginTop: spacing.md, marginBottom: spacing.lg },
});
