import { StyleSheet } from 'react-native';
import Animated, {
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { spacing, useTheme } from '@mobile/theme';

/** How far a page is scrolled, for the line at its top edge. */
export function useScrollEdge() {
  const offset = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler(e => offset.set(e.contentOffset.y));
  return { offset, onScroll };
}

/** A thin line at the top of a scrolling area; it shows only while something is scrolled under it. */
export function ScrollEdge({ offset }: { offset: SharedValue<number> }) {
  const { colors } = useTheme();
  const shown = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, offset.get() / spacing.sm)) }));
  return <Animated.View pointerEvents="none" style={[styles.edge, { backgroundColor: colors.border }, shown]} />;
}

const styles = StyleSheet.create({
  edge: { position: 'absolute', top: 0, left: 0, right: 0, height: StyleSheet.hairlineWidth },
});
