import type { ReactNode, Ref } from 'react';
import { RefreshControl, StyleSheet, View, type ViewStyle } from 'react-native';
import { KeyboardAwareScrollView, type KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
import { useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';
import { ScrollEdge, useScrollEdge } from '@mobile/components/ui/ScrollEdge';
import { spacing, useTheme } from '@mobile/theme';

type Props = {
  children: ReactNode;
  /** scroll: a scrolling page; fixed: the child manages its own list */
  preset?: 'scroll' | 'fixed' | 'form';
  edges?: Edge[];
  padded?: boolean;
  footer?: ReactNode;
  /** the title row (`Header` or a back bar): on every screen it stays at the top while the rest scrolls */
  header?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: ViewStyle;
  /** the scrolling part, to move it from outside (back to the top) */
  scrollRef?: Ref<KeyboardAwareScrollViewRef>;
};

/** Every screen: theme background, safe-area insets, and a scroll or keyboard-aware form container. */
export function Screen({
  children,
  preset = 'scroll',
  edges = ['top'],
  padded = true,
  footer,
  header,
  refreshing,
  onRefresh,
  contentStyle,
  scrollRef,
}: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { offset, onScroll } = useScrollEdge();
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
      {header ? <View style={[styles.header, { backgroundColor: colors.background }]}>{header}</View> : null}
      {preset === 'fixed' ? (
        <View style={[styles.root, padded && styles.padded, contentStyle]}>{children}</View>
      ) : (
        // every scrolling screen keeps a focused field above the keyboard (forms and inline fields alike)
        <View style={styles.root}>
          <KeyboardAwareScrollView
            ref={scrollRef}
            bottomOffset={spacing.xl}
            contentContainerStyle={inner}
            keyboardShouldPersistTaps="handled"
            refreshControl={preset === 'form' ? undefined : refresh}
            onScroll={onScroll}
            scrollEventThrottle={16}
          >
            {children}
          </KeyboardAwareScrollView>
          <ScrollEdge offset={offset} />
        </View>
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
  header: { paddingHorizontal: spacing.md, paddingBottom: spacing.xs },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.xs,
  },
});
