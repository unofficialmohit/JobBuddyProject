import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { toast } from '@mobile/lib/toast';
import { changePasswordSchema, type AuthTokens, type ChangePasswordInput } from '@jobbuddy/shared';
import { api } from '@mobile/api/client';
import { Button, ErrorNote, Screen, Text, TextField } from '@mobile/components/ui';
import { BackBar } from '@mobile/features/settings/parts/BackBar';
import { tx } from '@mobile/i18n';
import { mergedErrors, zodErrors } from '@mobile/lib/form';
import { leave } from '@mobile/navigation/actions';
import type { AppScreen } from '@mobile/navigation/types';
import { useSession } from '@mobile/store/session';
import { spacing } from '@mobile/theme';

/** Every other login is signed out, so the API returns a fresh pair for this device. */
const useChangePassword = () =>
  useMutation({
    mutationFn: async (body: ChangePasswordInput) =>
      (await api<{ tokens: AuthTokens }>('/account/password', { method: 'POST', body })).tokens,
    onSuccess: tokens => useSession.getState().setTokens(tokens.accessToken, tokens.refreshToken),
  });

export function ChangePasswordScreen({ navigation }: AppScreen<'ChangePassword'>) {
  const change = useChangePassword();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [local, setLocal] = useState<Record<string, string>>({});

  const submit = () => {
    const checked = changePasswordSchema.safeParse({ currentPassword: current, newPassword: next });
    const problems = zodErrors(checked.error);
    if (checked.success && next !== confirm) problems.confirm = tx('changePassword.mismatch');
    setLocal(problems);
    if (!checked.success || problems.confirm) return;
    change.mutate(checked.data, {
      onSuccess: () => {
        toast.success(tx('changePassword.done'));
        leave(navigation);
      },
    });
  };

  const e = mergedErrors(local, change.error);
  return (
    <Screen preset="form" header={<BackBar title={tx('changePassword.title')} onBack={() => leave(navigation)} />}>
      <View style={styles.form}>
        <Text variant="small" color="textDim">
          {tx('changePassword.intro')}
        </Text>
        <TextField
          label={tx('changePassword.current')}
          placeholder={tx('placeholders.password')}
          value={current}
          onChangeText={setCurrent}
          secret
          autoCapitalize="none"
          autoComplete="current-password"
          error={e.currentPassword}
          returnKeyType="next"
        />
        <TextField
          label={tx('changePassword.new')}
          placeholder={tx('placeholders.newPassword')}
          value={next}
          onChangeText={setNext}
          secret
          autoCapitalize="none"
          autoComplete="new-password"
          error={e.newPassword}
          returnKeyType="next"
        />
        <TextField
          label={tx('changePassword.confirm')}
          placeholder={tx('placeholders.confirmPassword')}
          value={confirm}
          onChangeText={setConfirm}
          secret
          autoCapitalize="none"
          autoComplete="new-password"
          error={e.confirm}
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        <ErrorNote error={Object.keys(e).length ? null : change.error} />
        <Button label={tx('changePassword.submit')} onPress={submit} busy={change.isPending} block />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.md },
});
