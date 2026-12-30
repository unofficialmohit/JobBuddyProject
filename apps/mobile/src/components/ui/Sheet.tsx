import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, useWindowDimensions, View, type FlatListProps } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import { GestureDetector, GestureHandlerRootView, useNativeGesture, usePanGesture } from 'react-native-gesture-handler';
import type { NativeGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  measure,
  scrollTo,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
  type AnimatedRef,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { tx } from '@mobile/i18n';
import { radius, spacing, useTheme } from '@mobile/theme';
import { curve, duration, FLICK_BACK, project, rubberBand, spring } from '@mobile/theme/motion';

type List = { gesture: NativeGesture; ref: AnimatedRef<Animated.FlatList>; offset: SharedValue<number> };
const ListContext = createContext<List | null>(null);

type Props = {
  open: boolean;
  onClose: () => void;
  /** always nearly full height, for content that loads or changes while the sheet is open */
  tall?: boolean;
  children: ReactNode;
};

/**
 * A panel that comes up from the bottom edge. It follows the finger: pull it down, or flick it, to close; let go early
 * and it settles back. A `SheetList` inside scrolls first, and the sheet moves once the list is at its top.
 */
export function Sheet(props: Props) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(props.open); // stays true until the sheet has left the screen
  if (props.open && !shown) setShown(true);
  return (
    <Modal
      visible={shown}
      transparent
      animationType={reduce ? 'fade' : 'none'}
      onRequestClose={props.onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <Body {...props} onHidden={() => setShown(false)} />
    </Modal>
  );
}

function Body({ open, onClose, tall, children, onHidden }: Props & { onHidden: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();

  const height = useSharedValue(0); // 0 until it is laid out
  const y = useSharedValue(0); // how far down from its resting place
  const leaving = useSharedValue(false);
  const dragStart = useSharedValue(0);
  const fingerStart = useSharedValue(0);
  const onList = useSharedValue(false); // the finger is on the list, not on the sheet around it
  const offset = useSharedValue(0);
  const ref = useAnimatedRef<Animated.FlatList>();

  useEffect(() => {
    if (height.get() === 0) {
      if (!open) onHidden(); // closed before it was ever seen
      return; // otherwise onLayout brings it in
    }
    if (open) {
      leaving.set(false);
      y.set(withTiming(0, { duration: duration.sheet, easing: curve.sheet }));
    } else if (!leaving.get()) {
      leaving.set(true);
      y.set(
        withTiming(height.get(), { duration: duration.enter, easing: curve.sheet }, finished => {
          if (finished) scheduleOnRN(onHidden);
        }),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only opening and closing moves it
  }, [open]);

  const onLayout = (e: LayoutChangeEvent) => {
    const first = height.get() === 0;
    height.set(e.nativeEvent.layout.height);
    if (!first) return;
    y.set(e.nativeEvent.layout.height);
    y.set(withTiming(0, { duration: duration.sheet, easing: curve.sheet }));
  };

  const gesture = useNativeGesture();
  const pan = usePanGesture({
    activeOffsetY: [-8, 8],
    failOffsetX: [-24, 24],
    simultaneousWith: gesture,
    onBegin: e => {
      const list = measure(ref);
      onList.set(list !== null && e.absoluteY >= list.pageY && e.absoluteY <= list.pageY + list.height);
    },
    onActivate: e => {
      if (leaving.get()) return;
      cancelAnimation(y); // caught on its way: carry on from where it is
      dragStart.set(y.get());
      fingerStart.set(e.translationY);
    },
    onUpdate: e => {
      if (leaving.get()) return;
      const next = dragStart.get() + e.translationY - fingerStart.get();
      if (onList.get() && (next <= 0 || (y.get() <= 0 && offset.get() > 0))) {
        // the list scrolls; the sheet takes over from here once the list is at its top
        y.set(0);
        dragStart.set(0);
        fingerStart.set(e.translationY);
        return;
      }
      y.set(next < 0 ? rubberBand(next, height.get()) : next);
      if (onList.get() && offset.get() > 0) scrollTo(ref, 0, 0, false); // one thing moves at a time
    },
    onDeactivate: e => {
      if (leaving.get() || y.get() === 0) return;
      const past = y.get() + project(e.velocityY) > height.get() / 2;
      if (past && !e.canceled && e.velocityY > -FLICK_BACK) {
        leaving.set(true);
        y.set(
          withSpring(height.get(), { ...spring.dismiss, velocity: e.velocityY }, finished => {
            if (finished) scheduleOnRN(onHidden);
          }),
        );
        scheduleOnRN(onClose);
      } else {
        y.set(withSpring(0, { ...spring.release, velocity: e.canceled ? 0 : e.velocityY }));
      }
    },
  });

  const sheetStyle = useAnimatedStyle(() => ({
    // out of sight until its height is known
    transform: [{ translateY: height.get() === 0 ? screen.height : y.get() }],
  }));
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: height.get() === 0 ? 0 : 1 - Math.min(1, Math.max(0, y.get() / height.get())),
  }));

  return (
    <GestureHandlerRootView style={styles.root}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}>
        <Pressable style={styles.root} onPress={onClose} accessibilityLabel={tx('common.close')} />
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View
          onLayout={onLayout}
          onAccessibilityEscape={onClose}
          style={[
            styles.sheet,
            tall ? styles.tall : styles.fitted,
            { backgroundColor: colors.card, paddingBottom: insets.bottom },
            sheetStyle,
          ]}
        >
          {/* pulled up a little, the sheet still reaches the bottom edge */}
          <View style={[styles.below, { backgroundColor: colors.card }]} />
          <View style={[styles.grabber, { backgroundColor: colors.input }]} />
          <ListContext.Provider value={{ gesture, ref, offset }}>{children}</ListContext.Provider>
        </Animated.View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

/** The scrolling list of a `Sheet`. */
export function SheetList<T>({
  startOffset = 0,
  ...list
}: Omit<FlatListProps<T>, 'onScroll' | 'CellRendererComponent'> & {
  /** where the list starts when `initialScrollIndex` is set */
  startOffset?: number;
}) {
  const sheet = useContext(ListContext);
  if (!sheet) throw new Error('SheetList must be inside a Sheet');
  const { gesture, ref, offset } = sheet;
  useEffect(() => offset.set(startOffset), [offset, startOffset]);
  const onScroll = useAnimatedScrollHandler(e => offset.set(e.contentOffset.y));
  return (
    <GestureDetector gesture={gesture}>
      <Animated.FlatList<T> ref={ref} {...list} onScroll={onScroll} bounces={false} overScrollMode="never" />
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: '#00000066' },
  sheet: { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderCurve: 'continuous' },
  fitted: { maxHeight: '70%' },
  tall: { height: '88%' },
  below: { position: 'absolute', top: '100%', left: 0, right: 0, height: 200 },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    borderRadius: radius.pill,
    marginTop: spacing.xs,
    marginBottom: spacing.xs,
  },
});
