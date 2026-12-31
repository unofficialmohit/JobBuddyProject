import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { z } from 'zod';
import { BackBar, FormFooter, RadioRow, Screen, Section, Skeleton, Text, TextField } from '@mobile/components/ui';
import { useJob, useJobContacts, useJobEmailed } from '@mobile/features/jobs/api';
import { tx } from '@mobile/i18n';
import { dayTime } from '@mobile/lib/format';
import { leave } from '@mobile/navigation/actions';
import type { AppScreen } from '@mobile/navigation/types';
import { spacing } from '@mobile/theme';

const MANUAL = 'manual';
const isEmail = (s: string) => z.email().safeParse(s.trim()).success;

/**
 * Step 1 of a direct email: pick who gets it (a saved contact or any address). Addresses emailed before say
 * so. Next opens the composer, prefilled for that person.
 */
export function SendEmailScreen({ route, navigation }: AppScreen<'SendEmail'>) {
  const { jobId } = route.params;
  const { data: job } = useJob(jobId);
  const { data: contacts, isPending: loadingContacts } = useJobContacts(jobId);
  const { data: emailed } = useJobEmailed(jobId);
  const emailedAt = new Map(emailed?.map(e => [e.email, e.at]) ?? []);

  const [recipient, setRecipient] = useState('');
  const [address, setAddress] = useState('');

  const chosen = recipient || (contacts?.length ? contacts[0]!.id : MANUAL);
  const manual = chosen === MANUAL;
  const ready = manual ? isEmail(address) : !loadingContacts;

  const next = () =>
    navigation.navigate(
      'SendEmailCompose',
      manual ? { jobId, to: address.trim().toLowerCase() } : { jobId, contactId: chosen },
    );

  return (
    <Screen
      preset="form"
      edges={['top', 'bottom']}
      contentStyle={styles.page}
      header={<BackBar title={tx('jobTools.send')} onBack={() => leave(navigation)} />}
    >
      <View style={styles.gap}>
        {job ? (
          <Text variant="bodyMedium">
            {job.title} · {job.company}
          </Text>
        ) : null}
        <Text variant="small" color="textDim">
          {tx('jobTools.pickHint')}
        </Text>
      </View>

      <Section rows title={tx('jobTools.to')}>
        {loadingContacts ? (
          <Skeleton height={56} />
        ) : (
          <View accessibilityRole="radiogroup">
            {contacts?.map(c => (
              <RadioRow
                key={c.id}
                label={c.name ?? c.email}
                selected={c.id === chosen}
                onPress={() => setRecipient(c.id)}
              >
                <Text numberOfLines={1}>{c.email}</Text>
                {c.name || c.role ? (
                  <Text variant="small" color="textDim" numberOfLines={1}>
                    {[c.name, c.role].filter(Boolean).join(' · ')}
                  </Text>
                ) : null}
                {emailedAt.has(c.email) ? (
                  <Text variant="caption" color="fitReview">
                    {`${tx('jobTools.alreadyEmailed')} · ${tx('jobTools.sentAt', { when: dayTime(emailedAt.get(c.email)) })}`}
                  </Text>
                ) : null}
              </RadioRow>
            ))}
            <RadioRow label={tx('jobTools.otherAddress')} selected={manual} onPress={() => setRecipient(MANUAL)}>
              <Text>{tx('jobTools.otherAddress')}</Text>
            </RadioRow>
            {manual ? (
              <View style={styles.address}>
                <TextField
                  label={tx('jobTools.address')}
                  placeholder={tx('placeholders.email')}
                  value={address}
                  onChangeText={setAddress}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
            ) : null}
          </View>
        )}
      </Section>
      <FormFooter label={tx('jobTools.next')} onSubmit={next} disabled={!ready} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { gap: spacing.lg, paddingTop: spacing.sm },
  gap: { gap: spacing.xs },
  address: { marginTop: spacing.md },
});
