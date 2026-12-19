import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Button, Text } from '@mobile/components/ui';
import { useJobCampaign } from '@mobile/features/jobs/api';
import { tx } from '@mobile/i18n';
import type { AppStackParams } from '@mobile/navigation/types';
import { spacing } from '@mobile/theme';

/** The job's way into a campaign: add it, or, once added, see which campaign holds it and who it goes to. */
export function JobCampaignAction({ jobId }: { jobId: string }) {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParams>>();
  const { data: inCampaign, isPending } = useJobCampaign(jobId);

  if (inCampaign) {
    return (
      <View style={styles.box}>
        <Button
          label={tx('addCampaign.added', { name: inCampaign.campaignName })}
          onPress={() => undefined}
          disabled
          block
        />
        <Text variant="small" color="textDim" numberOfLines={1} style={styles.to}>
          {tx('addCampaign.recipient', { email: inCampaign.toEmail })}
        </Text>
        <Button
          label={tx('addCampaign.view')}
          variant="outline"
          onPress={() => navigation.navigate('Campaign', { id: inCampaign.campaignId })}
          block
        />
      </View>
    );
  }
  return (
    <View style={styles.box}>
      <Button
        label={tx('addCampaign.add')}
        disabled={isPending}
        onPress={() => navigation.navigate('AddToCampaign', { jobId })}
        block
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, gap: spacing.xs },
  to: { textAlign: 'center' },
});
