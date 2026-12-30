import { StyleSheet, View } from 'react-native';
import { ErrorNote, SwitchRow } from '@mobile/components/ui';
import { useSaveJobList, useSettings } from '@mobile/features/account/api';
import { tx } from '@mobile/i18n';
import { radius, spacing, useTheme } from '@mobile/theme';

/** Whether the job list leaves out emailed jobs. Saved with the switch, apart from the profile form's own Save button. */
export function HideEmailedSwitch() {
  const { colors } = useTheme();
  const { data: settings } = useSettings();
  const save = useSaveJobList();
  // the switch shows the new state while it is being saved, and goes back if that fails
  const on = save.isPending ? save.variables.hideEmailed : !!settings?.jobs.hideEmailed;
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.card }]}>
      <SwitchRow
        label={tx('emailedJobs.hide')}
        hint={tx('emailedJobs.hideHelp')}
        value={on}
        onChange={hideEmailed => save.mutate({ hideEmailed })}
        disabled={!settings || save.isPending}
      />
      <ErrorNote error={save.error} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.xs,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
});
