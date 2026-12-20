import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Button, Text } from '@mobile/components/ui';
import { useJobCampaigns } from '@mobile/features/jobs/api';
import { tx } from '@mobile/i18n';
import type { AppStackParams } from '@mobile/navigation/types';
import { spacing } from '@mobile/theme';

/** The job page's footer: send one email now, or add the job to a campaign (it may join several). */
export function JobCampaignAction({ jobId }: { jobId: string }) {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParams>>();
  const { data: campaigns } = useJobCampaigns(jobId);
  const names = [...new Set(campaigns?.map(c => c.campaignName) ?? [])];
  return (
    <View style={styles.box}>
      {names.length ? (
        <Text variant="caption" color="textDim" numberOfLines={1} style={styles.center}>
          {tx('jobTools.inCampaigns', { names: names.join(', ') })}
        </Text>
      ) : null}
      <View style={styles.row}>
        <Button
          label={tx('jobTools.send')}
          variant="outline"
          onPress={() => navigation.navigate('SendEmail', { jobId })}
          style={styles.flex}
        />
        <Button
          label={tx('addCampaign.add')}
          onPress={() => navigation.navigate('AddToCampaign', { jobId })}
          style={styles.flex}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, gap: spacing.xs },
  row: { flexDirection: 'row', gap: spacing.xs },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
});
