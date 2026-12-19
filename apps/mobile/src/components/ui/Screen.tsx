import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';
import { spacing, useTheme } from '@mobile/theme';

type Props = {
  children: ReactNode;
  /** scroll: a scrolling page; fixed: the child manages its own list */
  preset?: 'scroll' | 'fixed' | 'form';
  edges?: Edge[];
  padded?: boolean;
  footer?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: ViewStyle;
};

/** Every screen: theme background, safe-area insets, and a scroll or keyboard-aware form container. */
export function Screen({
  children,
  preset = 'scroll',
  edges = ['top'],
  padded = true,
  footer,
  refreshing,
  onRefresh,
  contentStyle,
}: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const pad = {
    paddingTop: edges.includes('top') ? insets.top + spacing.xs : 0,
    paddingBottom: edges.includes('bottom') ? insets.bottom : 0,
  };
  const inner = [padded && styles.padded, styles.grow, contentStyle];
  const refresh = onRefresh ? (
    <RefreshControl
      refreshing={!!refreshing}
      onRefresh={onRefresh}
      tintColor={colors.primary}
      colors={[colors.primary]}
    />
  ) : undefined;

  return (
    <View style={[styles.root, { backgroundColor: colors.background }, pad]}>
      {preset === 'fixed' ? (
        <View style={[styles.root, padded && styles.padded, contentStyle]}>{children}</View>
      ) : preset === 'form' ? (
        <KeyboardAwareScrollView
          bottomOffset={spacing.xl}
          contentContainerStyle={inner}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </KeyboardAwareScrollView>
      ) : (
        <ScrollView contentContainerStyle={inner} keyboardShouldPersistTaps="handled" refreshControl={refresh}>
          {children}
        </ScrollView>
      )}
      {footer ? (
        <View style={[styles.footer, { borderTopColor: colors.border, backgroundColor: colors.background }]}>
          {footer}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  grow: { flexGrow: 1, paddingBottom: spacing.xxl },
  padded: { paddingHorizontal: spacing.md },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.xs,
  },
});
