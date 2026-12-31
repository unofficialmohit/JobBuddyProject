import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';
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
import { duration, stepBack, stepForward, transition } from '@mobile/theme/motion';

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
  const [came, setCame] = useState(stepForward); // from which side the current step came in
  const page = useRef<KeyboardAwareScrollViewRef>(null);
  useEffect(() => page.current?.scrollTo({ y: 0, animated: false }), [chosen]); // each step starts at its top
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
  const go = (to: SettingsFormKey, side: typeof stepForward | typeof stepBack) => {
    setCame(side);
    setChosen(to);
  };
  const next = () => go(STEPS[index + 1] ?? 'keys', stepForward);
  const formProps = { onDone: next, submitLabel: tx('setup.next') };
  // Back sits on the same row as the form's submit button
  const previous = STEPS[index - 1];
  const back = previous ? { label: tx('setup.back'), onPress: () => go(previous, stepBack) } : null;

  return (
    <Screen
      preset="form"
      scrollRef={page}
      header={
        <>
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
              <Animated.View
                key={k}
                style={[
                  styles.seg,
                  { backgroundColor: i <= index || done(k, status) ? colors.primary : colors.muted },
                  filling,
                ]}
              />
            ))}
          </View>
        </>
      }
    >
      <LayoutAnimationConfig skipEntering>
        <Animated.View key={step} entering={came}>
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
        </Animated.View>
      </LayoutAnimationConfig>
    </Screen>
  );
}

const filling = {
  transitionProperty: 'backgroundColor' as const,
  transitionDuration: duration.sheet,
  transitionTimingFunction: transition.out,
};

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, paddingTop: spacing.md },
  flex: { flex: 1, gap: 2 },
  bar: { flexDirection: 'row', gap: 4, marginTop: spacing.md },
  seg: { flex: 1, height: 4, borderRadius: radius.pill },
  intro: { marginTop: spacing.xs, marginBottom: spacing.lg },
});
