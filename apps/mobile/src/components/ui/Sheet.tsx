import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, useWindowDimensions, View, type FlatListProps } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import { GestureDetector, GestureHandlerRootView, useNativeGesture, usePanGesture } from 'react-native-gesture-handler';
import type { NativeGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  measure,
  scrollTo,
  useAnimatedReaction,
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
import { Glass, PaneContent } from '@mobile/components/ui/Glass';
import { tx } from '@mobile/i18n';
import { radius, spacing, useTheme } from '@mobile/theme';
import { curve, duration, FLICK_BACK, onceSteady, project, rubberBand, spring } from '@mobile/theme/motion';

type List = {
  gesture: NativeGesture;
  ref: AnimatedRef<Animated.FlatList>;
  offset: SharedValue<number>;
  /** the sheet has come in; until then its list builds nothing new */
  arrived: boolean;
};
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
  const drawn = useSharedValue(false); // the window is there
  return (
    <Modal
      visible={shown}
      transparent
      animationType={reduce ? 'fade' : 'none'}
      onRequestClose={props.onClose}
      onShow={() => drawn.set(true)}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <Body
        {...props}
        drawn={drawn}
        onHidden={() => {
          drawn.set(false);
          setShown(false);
        }}
      />
    </Modal>
  );
}

type BodyProps = Props & { drawn: SharedValue<boolean>; onHidden: () => void };

function Body({ open, onClose, tall, children, drawn, onHidden }: BodyProps) {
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
  const [arrived, setArrived] = useState(false);

  useEffect(() => {
    if (height.get() === 0) {
      if (!open) onHidden(); // closed before it was ever seen
      return; // otherwise it comes in below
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
    if (height.get() === 0) y.set(e.nativeEvent.layout.height); // below the edge
    height.set(e.nativeEvent.layout.height);
  };
  useAnimatedReaction(
    () => drawn.get() && height.get() > 0,
    (ready, was) => {
      if (!ready || was) return; // once: its height can change later on
      onceSteady(() => {
        if (leaving.get()) return; // closed meanwhile
        y.set(
          withTiming(0, { duration: duration.sheet, easing: curve.sheet }, () => {
            if (!leaving.get()) scheduleOnRN(setArrived, true); // also when a finger caught it on its way
          }),
        );
      });
    },
  );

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
          style={[tall ? styles.tall : styles.fitted, { paddingBottom: insets.bottom }, sheetStyle]}
        >
          <Glass kind="pane" style={styles.pane} />
          <View style={[styles.grabber, { backgroundColor: colors.input }]} />
          <PaneContent>
            <ListContext.Provider value={{ gesture, ref, offset, arrived }}>{children}</ListContext.Provider>
          </PaneContent>
        </Animated.View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

/**
 * The scrolling list of a `Sheet`. While the sheet comes in it stays as it opened, with the rows that are in view: rows
 * built meanwhile would make the sheet stutter.
 */
export function SheetList<T>({
  startOffset = 0,
  ...list
}: Omit<FlatListProps<T>, 'onScroll' | 'CellRendererComponent'> & {
  /** where the list starts when `initialScrollIndex` is set */
  startOffset?: number;
}) {
  const sheet = useContext(ListContext);
  if (!sheet) throw new Error('SheetList must be inside a Sheet');
  const { gesture, ref, offset, arrived } = sheet;
  const [first] = useState(list);
  useEffect(() => offset.set(startOffset), [offset, startOffset]);
  const onScroll = useAnimatedScrollHandler(e => offset.set(e.contentOffset.y));
  return (
    <GestureDetector gesture={gesture}>
      <Animated.FlatList<T>
        ref={ref}
        {...(arrived ? list : first)}
        windowSize={arrived ? list.windowSize : 1}
        onScroll={onScroll}
        bounces={false}
        overScrollMode="never"
      />
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: '#00000066' },
  fitted: { maxHeight: '70%' },
  tall: { height: '88%' },
  // taller than the sheet: pulled up a little, it still reaches the bottom edge
  pane: {
    position: 'absolute',
    top: 0,
    bottom: -200,
    left: -1, // the lines at its sides stay out of sight
    right: -1,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
  },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    borderRadius: radius.pill,
    marginTop: spacing.xs,
    marginBottom: spacing.xs,
  },
});
