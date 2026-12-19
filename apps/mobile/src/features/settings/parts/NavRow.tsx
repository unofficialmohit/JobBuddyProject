import type { LucideIcon } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { Row, Text } from '@mobile/components/ui';
import { spacing, useTheme } from '@mobile/theme';

/** A list row that opens another screen: icon, title, optional hint, chevron. */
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
    <Row onPress={onPress} accessibilityLabel={hint ? `${title}. ${hint}` : title}>
      <View style={styles.row}>
        <Icon size={22} color={colors.primary} />
        <View style={styles.flex}>
          <Text variant="bodyMedium" numberOfLines={1}>
            {title}
          </Text>
          {hint ? (
            <Text variant="caption" color="textDim" numberOfLines={2}>
              {hint}
            </Text>
          ) : null}
        </View>
        <ChevronRight size={20} color={colors.textDim} />
      </View>
    </Row>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
});
