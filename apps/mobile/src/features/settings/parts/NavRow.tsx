import type { LucideIcon } from '@mobile/components/ui/icons';
import { StyleSheet, View } from 'react-native';
import { GroupRow, Text } from '@mobile/components/ui';
import { radius, spacing, useTheme, type Colors } from '@mobile/theme';

/** A row of a `Group` that opens another screen: icon, title, optional hint or state, arrow. */
export function NavRow({
  icon: Icon,
  title,
  hint,
  state,
  onPress,
}: {
  icon: LucideIcon;
  title: string;
  hint?: string;
  /** how it stands in a word or two, beside the title so the row stays one line; `spoken` says it in full */
  state?: { text: string; spoken: string; color?: keyof Colors };
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const more = hint ?? state?.spoken;
  return (
    <GroupRow
      onPress={onPress}
      accessibilityLabel={more ? `${title}. ${more}` : title}
      mark={
        <View style={[styles.tile, { backgroundColor: colors.accent }]}>
          <Icon size={18} color={colors.primary} />
        </View>
      }
    >
      <View style={styles.line}>
        <Text variant="bodyMedium" numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        {state ? (
          <Text variant="small" color={state.color ?? 'textDim'} numberOfLines={1}>
            {state.text}
          </Text>
        ) : null}
      </View>
      {hint ? (
        <Text variant="caption" color="textDim" numberOfLines={2}>
          {hint}
        </Text>
      ) : null}
    </GroupRow>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  title: { flex: 1 },
  tile: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
