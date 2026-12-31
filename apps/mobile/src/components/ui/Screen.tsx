import { createContext, useContext, useLayoutEffect, useState, type ReactNode, type Ref } from 'react';
import { RefreshControl, StyleSheet, View, type ViewStyle } from 'react-native';
import {
  KeyboardAwareScrollView,
  KeyboardStickyView,
  type KeyboardAwareScrollViewRef,
} from 'react-native-keyboard-controller';
import { useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';
import { BottomSpace } from '@mobile/components/ui/BottomSpace';
import { GlassGroup } from '@mobile/components/ui/Glass';
import { ScrollEdge, useScrollEdge } from '@mobile/components/ui/ScrollEdge';
import { spacing, useTheme } from '@mobile/theme';

type Props = {
  children: ReactNode;
  /** scroll: a scrolling page; fixed: the child manages its own list */
  preset?: 'scroll' | 'fixed' | 'form';
  edges?: Edge[];
  padded?: boolean;
  /** stays at the bottom while the page scrolls; what is deeper in the page puts its own there with `Footer` */
  footer?: ReactNode;
  /** the title row (`Header` or a back bar): on every screen it stays at the top while the rest scrolls */
  header?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: ViewStyle;
  /** the scrolling part, to move it from outside (back to the top) */
  scrollRef?: Ref<KeyboardAwareScrollViewRef>;
};

const Lend = createContext<((footer: ReactNode) => void) | null>(null);

/**
 * Puts what is in it into the fixed footer of the `Screen` it is on, above what the screen has there itself. So a form
 * deep in a page keeps its own state and still has its button in view, also while the keyboard is open. One at a time on
 * a screen.
 */
export function Footer({ children }: { children: ReactNode }) {
  const lend = useContext(Lend);
  if (!lend) throw new Error('Footer must be inside a Screen');
  useLayoutEffect(() => {
    lend(children);
    return () => lend(null);
  }, [lend, children]);
  return null;
}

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
  const space = useContext(BottomSpace);
  const [lent, setLent] = useState<ReactNode>(null);
  const [barHeight, setBarHeight] = useState(0);
  const [ownHeight, setOwnHeight] = useState(0);
  const hasFooter = !!footer || !!lent;
  // while someone types, the button of the form stands on the keyboard; the screen's own buttons stay behind it
  const behind = footer ? ownHeight + spacing.sm : 0;
  const below = hasFooter ? 0 : space; // what is under the page: a footer keeps clear of the tab bar itself
  const pad = {
    paddingTop: edges.includes('top') ? insets.top + spacing.xs : 0,
    paddingBottom: edges.includes('bottom') ? insets.bottom : 0,
  };
  const inner = [
    padded && styles.padded,
    styles.grow,
    contentStyle,
    below ? { paddingBottom: below + spacing.md } : null,
  ];
  const refresh = onRefresh ? (
    <RefreshControl
      refreshing={!!refreshing}
      onRefresh={onRefresh}
      tintColor={colors.primary}
      colors={[colors.primary]}
    />
  ) : undefined;

  const page = (
    <View style={[styles.root, { backgroundColor: colors.background }, pad]}>
      {header ? <View style={[styles.header, { backgroundColor: colors.background }]}>{header}</View> : null}
      {preset === 'fixed' ? (
        <BottomSpace.Provider value={below}>
          <View style={[styles.root, padded && styles.padded, contentStyle]}>{children}</View>
        </BottomSpace.Provider>
      ) : (
        // every scrolling screen keeps a focused field above the keyboard (forms and inline fields alike)
        <View style={styles.root}>
          <KeyboardAwareScrollView
            ref={scrollRef}
            bottomOffset={spacing.xl + (lent ? barHeight - behind : 0)}
            contentContainerStyle={inner}
            keyboardShouldPersistTaps="handled"
            refreshControl={preset === 'form' ? undefined : refresh}
            onScroll={onScroll}
            scrollEventThrottle={16}
            scrollIndicatorInsets={{ bottom: below }}
          >
            {children}
          </KeyboardAwareScrollView>
          <ScrollEdge offset={offset} />
        </View>
      )}
      {hasFooter ? (
        <KeyboardStickyView
          enabled={!!lent}
          // the keyboard also covers what the page keeps free at its bottom
          offset={{ opened: pad.paddingBottom + space + behind }}
          onLayout={e => setBarHeight(e.nativeEvent.layout.height)}
          style={[
            styles.footer,
            { borderTopColor: colors.border, backgroundColor: colors.background, paddingBottom: spacing.sm + space },
          ]}
        >
          {lent ? <GlassGroup style={styles.buttons}>{lent}</GlassGroup> : null}
          {footer ? (
            <GlassGroup onLayout={e => setOwnHeight(e.nativeEvent.layout.height)} style={styles.buttons}>
              {footer}
            </GlassGroup>
          ) : null}
        </KeyboardStickyView>
      ) : null}
    </View>
  );
  return <Lend.Provider value={setLent}>{page}</Lend.Provider>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  grow: { flexGrow: 1, paddingBottom: spacing.xxl },
  padded: { paddingHorizontal: spacing.md },
  header: { paddingHorizontal: spacing.md, paddingBottom: spacing.xs },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.xs },
});
