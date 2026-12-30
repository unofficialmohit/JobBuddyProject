import { useState } from 'react';
import { View } from 'react-native';
import { toast } from '@mobile/lib/toast';
import { contactInputSchema } from '@jobbuddy/shared';
import { Button, ErrorNote, TextField } from '@mobile/components/ui';
import { ContactSheet } from '@mobile/features/contacts/ContactSheet';
import { useAddContact } from '@mobile/features/contacts/api';
import { tx } from '@mobile/i18n';
import { mergedErrors, zodErrors } from '@mobile/lib/form';
import { spacing } from '@mobile/theme';

const EMPTY = { email: '', name: '', role: '', company: '', domain: '' };

export function AddContact({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const add = useAddContact();
  const [form, setForm] = useState(EMPTY);
  const [local, setLocal] = useState<Record<string, string>>({});
  const errors = mergedErrors(local, add.error);
  const set = (key: keyof typeof EMPTY) => (v: string) => setForm(f => ({ ...f, [key]: v }));

  const close = () => {
    add.reset();
    setLocal({});
    onClose();
  };

  const submit = () => {
    const input = Object.fromEntries(
      Object.entries(form)
        .filter(([, v]) => v.trim())
        .map(([k, v]) => [k, v.trim()]),
    );
    const parsed = contactInputSchema.safeParse(input);
    if (!parsed.success) return setLocal(zodErrors(parsed.error));
    setLocal({});
    add.mutate(parsed.data, {
      onSuccess: c => {
        toast.success(tx('contacts.addedToast', { name: c.name ?? c.email }));
        setForm(EMPTY);
        close();
      },
    });
  };

  return (
    <ContactSheet visible={visible} title={tx('contacts.addTitle')} subtitle={tx('contacts.addBody')} onClose={close}>
      <View style={{ gap: spacing.lg }}>
        <TextField
          label={tx('contacts.email')}
          placeholder={tx('placeholders.email')}
          value={form.email}
          onChangeText={set('email')}
          error={errors.email}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <TextField
          label={tx('contacts.company')}
          placeholder={tx('placeholders.company')}
          value={form.company}
          onChangeText={set('company')}
          error={errors.company}
        />
        <TextField
          label={tx('contacts.name')}
          placeholder={tx('placeholders.personName')}
          optional
          value={form.name}
          onChangeText={set('name')}
          error={errors.name}
        />
        <TextField
          label={tx('contacts.role')}
          placeholder={tx('placeholders.personRole')}
          optional
          value={form.role}
          onChangeText={set('role')}
          error={errors.role}
        />
        <TextField
          label={tx('contacts.domain')}
          placeholder={tx('placeholders.domain')}
          optional
          hint={tx('contacts.domainHint')}
          value={form.domain}
          onChangeText={set('domain')}
          error={errors.domain}
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <ErrorNote error={Object.keys(errors).length ? null : add.error} />
        <Button
          label={add.isPending ? tx('contacts.adding') : tx('contacts.add')}
          onPress={submit}
          busy={add.isPending}
          block
        />
      </View>
    </ContactSheet>
  );
}
