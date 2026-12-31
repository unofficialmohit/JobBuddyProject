import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { loginSchema, signupSchema } from '@jobbuddy/shared';
import { AppLogo, Button, FormFooter, Header, Screen, Text, TextField } from '@mobile/components/ui';
import { getBaseUrl } from '@mobile/api/baseUrl';
import { AppearanceButtons } from '@mobile/features/appearance/AppearanceButtons';
import { useAuth } from '@mobile/features/account/api';
import { useBackToExit } from '@mobile/hooks/useBackToExit';
import { tx } from '@mobile/i18n';
import { formError, mergedErrors, zodErrors } from '@mobile/lib/form';
import type { AuthScreen as Props } from '@mobile/navigation/types';
import { spacing } from '@mobile/theme';
import { greet } from '@mobile/theme/motion';

/** The page comes up in parts once per app start, not each time someone switches between the two forms. */
let greeted = false;

function AuthForm({ mode, onSwitch }: { mode: 'login' | 'signup'; onSwitch: () => void }) {
  useBackToExit();
  const auth = useAuth(mode);
  const [first] = useState(() => !greeted);
  useEffect(() => {
    greeted = true;
  }, []);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [local, setLocal] = useState<Record<string, string>>({});

  const submit = () => {
    const checked = (mode === 'login' ? loginSchema : signupSchema).safeParse({ email, password });
    setLocal(zodErrors(checked.error));
    if (checked.success) auth.mutate(checked.data);
  };

  const e = mergedErrors(local, auth.error);
  return (
    <Screen
      preset="form"
      edges={['top', 'bottom']}
      contentStyle={styles.wrap}
      header={
        <Header
          title="JobBuddy"
          size="small"
          left={
            <View style={styles.logo}>
              <AppLogo size={32} />
            </View>
          }
          right={<AppearanceButtons />}
        />
      }
    >
      <Animated.View entering={first ? greet[0] : undefined} style={styles.head}>
        <Text variant="title" accessibilityRole="header">
          {mode === 'login' ? tx('auth.loginTitle') : tx('auth.signupTitle')}
        </Text>
        <Text color="textDim">{tx('auth.tagline')}</Text>
      </Animated.View>
      <Animated.View entering={first ? greet[1] : undefined} style={styles.form}>
        <TextField
          label={tx('auth.email')}
          placeholder={tx('placeholders.email')}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          textContentType="emailAddress"
          error={e.email}
          returnKeyType="next"
        />
        <TextField
          label={tx('auth.password')}
          placeholder={tx('placeholders.password')}
          value={password}
          onChangeText={setPassword}
          secret
          autoCapitalize="none"
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          error={e.password}
          hint={mode === 'signup' ? tx('auth.passwordHint') : undefined}
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        <Button
          variant="ghost"
          label={mode === 'login' ? tx('auth.toSignup') : tx('auth.toLogin')}
          onPress={onSwitch}
          block
        />
      </Animated.View>
      <FormFooter
        label={mode === 'login' ? tx('auth.login') : tx('auth.signup')}
        onSubmit={submit}
        busy={auth.isPending}
        error={formError(auth.error, local)}
      />
      {__DEV__ ? (
        <Text variant="caption" color="textDim" center>
          {tx('auth.server', { url: getBaseUrl() })}
        </Text>
      ) : null}
    </Screen>
  );
}

export const LoginScreen = ({ navigation }: Props<'Login'>) => (
  <AuthForm mode="login" onSwitch={() => navigation.replace('Signup')} />
);
export const SignupScreen = ({ navigation }: Props<'Signup'>) => (
  <AuthForm mode="signup" onSwitch={() => navigation.replace('Login')} />
);

const styles = StyleSheet.create({
  logo: { marginRight: spacing.sm },
  wrap: { gap: spacing.xl, paddingTop: spacing.xl, paddingBottom: spacing.xl },
  head: { gap: spacing.xxs },
  form: { gap: spacing.md },
});
