import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { z } from 'zod';
import { Button, Screen, Section, Skeleton, Text, TextField } from '@mobile/components/ui';
import { BackBar } from '@mobile/features/jobs/BackBar';
import { RadioRow } from '@mobile/features/jobs/RadioRow';
import { useJob, useJobContacts, useJobEmailed } from '@mobile/features/jobs/api';
import { tx } from '@mobile/i18n';
import { dayTime } from '@mobile/lib/format';
import { leave } from '@mobile/navigation/actions';
import type { AppScreen } from '@mobile/navigation/types';
import { radius, spacing, useTheme } from '@mobile/theme';

const MANUAL = 'manual';
const isEmail = (s: string) => z.email().safeParse(s.trim()).success;

/**
 * Step 1 of a direct email: pick who gets it (a saved contact or any address). Addresses emailed before carry a
 * badge. Next opens the composer, prefilled for that person.
 */
export function SendEmailScreen({ route, navigation }: AppScreen<'SendEmail'>) {
  const { jobId } = route.params;
  const { colors } = useTheme();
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
      footer={<Button label={tx('jobTools.next')} onPress={next} disabled={!ready} block />}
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

      <Section title={tx('jobTools.to')}>
        {loadingContacts ? (
          <Skeleton height={56} />
        ) : (
          <View style={styles.gap} accessibilityRole="radiogroup">
            {contacts?.map(c => (
              <RadioRow
                key={c.id}
                label={c.name ?? c.email}
                selected={c.id === chosen}
                onPress={() => setRecipient(c.id)}
              >
                <View style={styles.emailRow}>
                  <Text variant="bodyMedium" numberOfLines={1} style={styles.shrink}>
                    {c.email}
                  </Text>
                  {emailedAt.has(c.email) ? (
                    <View style={[styles.badge, { backgroundColor: colors.fitReview }]}>
                      <Text variant="caption" color="onPrimary" numberOfLines={1}>
                        {tx('jobTools.alreadyEmailed')}
                      </Text>
                    </View>
                  ) : null}
                </View>
                {emailedAt.has(c.email) ? (
                  <Text variant="caption" color="textDim">
                    {tx('jobTools.sentAt', { when: dayTime(emailedAt.get(c.email)) })}
                  </Text>
                ) : null}
                {c.name || c.role ? (
                  <Text variant="small" color="textDim" numberOfLines={1}>
                    {[c.name, c.role].filter(Boolean).join(' · ')}
                  </Text>
                ) : null}
              </RadioRow>
            ))}
            <RadioRow label={tx('jobTools.otherAddress')} selected={manual} onPress={() => setRecipient(MANUAL)}>
              <Text variant="bodyMedium">{tx('jobTools.otherAddress')}</Text>
            </RadioRow>
            {manual ? (
              <TextField
                label={tx('jobTools.address')}
                placeholder={tx('placeholders.email')}
                value={address}
                onChangeText={setAddress}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
            ) : null}
          </View>
        )}
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { gap: spacing.lg, paddingTop: spacing.sm },
  gap: { gap: spacing.xs },
  emailRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  shrink: { flexShrink: 1 },
  badge: { borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
});
