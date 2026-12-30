import type { LucideIcon } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { GroupRow, Text } from '@mobile/components/ui';
import { radius, useTheme } from '@mobile/theme';

/** A row of a `Group` that opens another screen: icon, title, optional hint, arrow. */
export function NavRow({
  icon: Icon,
  title,
  hint,
  onPress,
}: {
  icon: LucideIcon;
  title: string;
  hint?: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <GroupRow
      onPress={onPress}
      accessibilityLabel={hint ? `${title}. ${hint}` : title}
      mark={
        <View style={[styles.tile, { backgroundColor: colors.accent }]}>
          <Icon size={18} color={colors.primary} />
        </View>
      }
    >
      <Text variant="bodyMedium" numberOfLines={1}>
        {title}
      </Text>
      {hint ? (
        <Text variant="caption" color="textDim" numberOfLines={2}>
          {hint}
        </Text>
      ) : null}
    </GroupRow>
  );
}

const styles = StyleSheet.create({
  tile: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
