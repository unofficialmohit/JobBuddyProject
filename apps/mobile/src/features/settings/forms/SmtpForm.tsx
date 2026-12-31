import { useState } from 'react';
import { Keyboard, Linking, View } from 'react-native';
import { toast } from '@mobile/lib/toast';
import {
  SMTP_PRESETS,
  SMTP_PRESET_NAMES,
  smtpSettingsSchema,
  type SettingsView,
  type SmtpPreset,
} from '@jobbuddy/shared';
import { Button, FormFooter, FormSkeleton, Section, Select, SwitchRow, Text, TextField } from '@mobile/components/ui';
import { useSaveSmtp, useSettings, useTestSmtp } from '@mobile/features/account/api';
import { gap } from '@mobile/features/settings/forms/styles';
import { tx } from '@mobile/i18n';
import { errorMessage } from '@mobile/api/client';
import { formError, mergedErrors, zodErrors, type FormProps } from '@mobile/lib/form';

const APP_PASSWORDS = 'https://myaccount.google.com/apppasswords';

function Inner({ onDone, submitLabel = tx('smtp.saveCheck'), settings }: FormProps & { settings: SettingsView }) {
  const saved = settings.smtp;
  const save = useSaveSmtp();
  const test = useTestSmtp();
  const start = saved ?? { preset: 'gmail' as SmtpPreset, ...SMTP_PRESETS.gmail, user: '', fromName: '', replyTo: '' };
  const [preset, setPreset] = useState<SmtpPreset>(start.preset);
  const [host, setHost] = useState(start.host);
  const [port, setPort] = useState(String(start.port));
  const [secure, setSecure] = useState(start.secure);
  const [imapHost, setImapHost] = useState(start.imapHost);
  const [imapPort, setImapPort] = useState(String(start.imapPort));
  const [user, setUser] = useState(start.user);
  const [password, setPassword] = useState('');
  const [fromName, setFromName] = useState(start.fromName);
  const [replyTo, setReplyTo] = useState(start.replyTo ?? '');
  const [local, setLocal] = useState<Record<string, string>>({});
  const [checkFailed, setCheckFailed] = useState(false);

  const choosePreset = (next: SmtpPreset) => {
    setPreset(next);
    if (next === 'custom') return;
    const p = SMTP_PRESETS[next];
    setHost(p.host);
    setPort(String(p.port));
    setSecure(p.secure);
    setImapHost(p.imapHost);
    setImapPort(String(p.imapPort));
  };

  const submit = () => {
    const checked = smtpSettingsSchema.safeParse({
      preset,
      host,
      port: Number(port),
      secure,
      imapHost,
      imapPort: Number(imapPort),
      user,
      password: password || undefined,
      fromName,
      replyTo: replyTo.trim() || undefined,
    });
    const errs = zodErrors(checked.error);
    if (!saved?.password.set && !password) errs.password = tx('smtp.needPassword');
    setLocal(errs);
    if (!checked.success || errs.password) return toast.error(tx('common.checkFields'));
    setCheckFailed(false);
    save.mutate(checked.data, {
      onSuccess: () => {
        setPassword('');
        test.mutate(undefined, {
          onSuccess: () => {
            toast.success(tx('smtp.saved'));
            onDone?.();
          },
          onError: () => {
            Keyboard.dismiss(); // room to read why
            setCheckFailed(true);
          },
        });
      },
    });
  };

  const e = mergedErrors(local, save.error);
  const help =
    preset === 'gmail' ? (
      <Text variant="caption" color="textDim">
        {tx('smtp.help.gmail')}{' '}
        <Text
          variant="caption"
          color="primary"
          accessibilityRole="link"
          onPress={() => void Linking.openURL(APP_PASSWORDS)}
          style={{ textDecorationLine: 'underline' }}
        >
          {tx('smtp.help.gmailLink')}
        </Text>
      </Text>
    ) : preset === 'custom' ? null : (
      <Text variant="caption" color="textDim">
        {tx(`smtp.help.${preset}`)}
      </Text>
    );

  return (
    <View style={gap.form}>
      <Select
        label={tx('smtp.provider')}
        value={preset}
        onChange={choosePreset}
        options={SMTP_PRESET_NAMES.map(p => ({ value: p, label: tx(`smtp.presets.${p}`) }))}
      />
      {help}
      <TextField
        label={tx('smtp.email')}
        placeholder={tx('placeholders.email')}
        value={user}
        onChangeText={setUser}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        error={e.user}
      />
      <TextField
        label={tx('smtp.password')}
        placeholder={tx('placeholders.smtpPassword')}
        value={password}
        onChangeText={setPassword}
        secret
        autoCapitalize="none"
        autoCorrect={false}
        error={e.password}
        hint={saved?.password.set ? tx('smtp.passwordSaved') : tx('common.keyEncrypted')}
      />
      <TextField
        label={tx('smtp.fromName')}
        placeholder={tx('placeholders.personName')}
        value={fromName}
        onChangeText={setFromName}
        autoComplete="name"
        error={e.fromName}
      />
      <TextField
        label={tx('smtp.replyTo')}
        placeholder={tx('placeholders.email')}
        optional
        value={replyTo}
        onChangeText={setReplyTo}
        keyboardType="email-address"
        autoCapitalize="none"
        error={e.replyTo}
      />

      <Section title={tx('smtp.server')}>
        <View style={gap.row}>
          <View style={{ flex: 2 }}>
            <TextField
              label={tx('smtp.host')}
              placeholder={tx('placeholders.smtpHost')}
              value={host}
              onChangeText={setHost}
              autoCapitalize="none"
              error={e.host}
            />
          </View>
          <View style={gap.cell}>
            <TextField
              label={tx('smtp.port')}
              placeholder={tx('placeholders.smtpPort')}
              value={port}
              onChangeText={setPort}
              keyboardType="number-pad"
              error={e.port}
            />
          </View>
        </View>
        <View style={gap.row}>
          <View style={{ flex: 2 }}>
            <TextField
              label={tx('smtp.imapHost')}
              placeholder={tx('placeholders.imapHost')}
              value={imapHost}
              onChangeText={setImapHost}
              autoCapitalize="none"
              error={e.imapHost}
              hint={tx('smtp.imapHint')}
            />
          </View>
          <View style={gap.cell}>
            <TextField
              label={tx('smtp.port')}
              placeholder={tx('placeholders.imapPort')}
              value={imapPort}
              onChangeText={setImapPort}
              keyboardType="number-pad"
              error={e.imapPort}
            />
          </View>
        </View>
        <SwitchRow label={tx('smtp.tls')} hint={tx('smtp.tlsHint')} value={secure} onChange={setSecure} />
      </Section>

      <FormFooter
        label={submitLabel}
        busy={save.isPending || test.isPending}
        onSubmit={submit}
        error={checkFailed ? null : formError(save.error, local)}
        note={
          checkFailed ? (
            <View accessibilityRole="alert" style={{ gap: 4 }}>
              <Text variant="smallMedium" color="danger">
                {tx('smtp.loginFailed')}
              </Text>
              <Text variant="small" color="textDim">{`${errorMessage(test.error)} ${tx('smtp.loginFailedHint')}`}</Text>
            </View>
          ) : null
        }
      >
        {checkFailed && onDone ? <Button variant="ghost" label={tx('smtp.continueAnyway')} onPress={onDone} /> : null}
      </FormFooter>
    </View>
  );
}

export function SmtpForm(props: FormProps) {
  const { data } = useSettings();
  return data ? <Inner {...props} settings={data} /> : <FormSkeleton />;
}
