import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import {
  CommonActions,
  type NavigationHelpers,
  type ParamListBase,
  type TabNavigationState,
} from '@react-navigation/native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Glass, Touchable, useRealGlass } from '@mobile/components/ui';
import { TabIcon } from '@mobile/navigation/TabIcon';
import { LENGTH } from '@mobile/navigation/tabMotion';
import type { TabParams } from '@mobile/navigation/types';
import { fonts, spacing, useTheme } from '@mobile/theme';
import { highlight, softShadow } from '@mobile/theme/glass';
import { spring } from '@mobile/theme/motion';

const HEIGHT = 60;
const INSET = 4; // from the edge of the bar to the highlight
const WIDEST = 460;
const evenly = (t: number) => t;

/** Where the bar floats: above the phone's own buttons, on an iPhone a little into the strip of its home line. */
function useBottom() {
  const { bottom } = useSafeAreaInsets();
  return Platform.OS === 'ios' ? Math.max(spacing.sm, bottom - 10) : bottom + spacing.xs;
}

/** How much of a page the bar covers. */
export const useTabBarSpace = () => useBottom() + HEIGHT;

type Props = {
  state: TabNavigationState<ParamListBase>;
  navigation: NavigationHelpers<ParamListBase, { tabPress: { data: undefined; canPreventDefault: true } }>;
  title: (name: keyof TabParams) => string;
};

/**
 * The tabs: a bar of glass that floats over the page, with a highlight that slides to the chosen one. It is ours,
 * because the phone's own bar takes only still pictures. Bar and icons move with React Native's own native animations,
 * not with Reanimated: those change only the views that move, while Reanimated has the layout of the whole app looked
 * at again on every frame, and here a dozen views move at once, just as a page is being built.
 */
export function TabBar({ state, navigation, title }: Props) {
  const { colors, dark } = useTheme();
  const bottom = useBottom();
  const reduce = useReducedMotion();
  const real = useRealGlass();
  const window = useWindowDimensions();
  const count = state.routes.length;
  const width = (Math.min(WIDEST, window.width - 2 * spacing.sm) - 2 * INSET) / count; // of one tab
  const [at] = useState(() => new Animated.Value(state.index));
  const goal = useRef(state.index);

  const slideTo = (index: number) => {
    if (goal.current === index) return;
    goal.current = index;
    if (reduce) at.setValue(index);
    else Animated.spring(at, { ...spring.slide, toValue: index, useNativeDriver: true }).start();
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a tab opened from elsewhere, or the way back
  useEffect(() => slideTo(state.index), [state.index]);

  const press = (index: number) => {
    const route = state.routes[index]!;
    slideTo(index);
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (index !== state.index && !event.defaultPrevented)
      navigation.dispatch({ ...CommonActions.navigate(route.name, route.params), target: state.key });
  };
  // the tabs keep the same function, or each of them would be drawn again on every switch
  const latest = useRef(press);
  useEffect(() => {
    latest.current = press;
  });
  const onPress = useCallback((index: number) => latest.current(index), []);

  const slides = useMemo(() => {
    // on a tab, half way to the next, on it: there it is longest and thinnest
    const halves = Array.from({ length: 2 * count - 1 }, (_, i) => i / 2);
    const between = (rest: number, moving: number) =>
      at.interpolate({ inputRange: halves, outputRange: halves.map(i => (i % 1 ? moving : rest)) });
    return {
      transform: [
        { translateX: Animated.multiply(at, width) },
        { scaleX: between(1, 1.12) },
        { scaleY: between(1, 0.92) },
      ],
    };
  }, [at, count, width]);

  const ground = highlight(colors, dark);
  const inks = useMemo(
    () => ({ idle: colors.textDim, active: colors.primary, ground }),
    [colors.textDim, colors.primary, ground],
  );

  return (
    <View pointerEvents="box-none" style={[styles.place, { paddingBottom: bottom }]}>
      {/* kept as a picture: Android would blur the shadow again for every frame of a page moving under the bar */}
      <View
        pointerEvents="none"
        renderToHardwareTextureAndroid
        style={[
          StyleSheet.absoluteFill,
          styles.fade,
          { backgroundImage: `linear-gradient(180deg, ${colors.background}00 0%, ${colors.background} 65%)` },
        ]}
      >
        {real ? null : <View style={[styles.shape, { boxShadow: softShadow(dark) }]} />}
      </View>
      <Glass kind="bar" accessibilityRole="tablist" style={[styles.shape, styles.bar]}>
        <View style={styles.tabs}>
          <Animated.View style={[styles.highlight, { width }, slides]}>
            <View style={[styles.lens, { backgroundColor: ground }]} />
          </Animated.View>
          {state.routes.map(({ key, name }, index) => (
            <Tab
              key={key}
              name={name as keyof TabParams}
              label={title(name as keyof TabParams)}
              index={index}
              at={at}
              focused={index === state.index}
              inks={inks}
              still={reduce}
              onPress={onPress}
            />
          ))}
        </View>
      </Glass>
    </View>
  );
}

const Tab = memo(function Tab({
  name,
  label,
  index,
  at,
  focused,
  inks,
  still,
  onPress,
}: {
  name: keyof TabParams;
  label: string;
  index: number;
  /** where the highlight is, in tabs from the left */
  at: Animated.Value;
  focused: boolean;
  inks: { idle: string; active: string; ground: string };
  /** less motion: the icon fills in and does not play */
  still: boolean;
  onPress: (index: number) => void;
}) {
  const [clock] = useState(() => new Animated.Value(0));
  const [on, off] = useMemo(() => {
    // fills in as the highlight arrives
    const near = (here: number, away: number) =>
      at.interpolate({
        inputRange: [index - 1, index, index + 1],
        outputRange: [away, here, away],
        extrapolate: 'clamp',
      });
    return [near(1, 0), near(0, 1)];
  }, [at, index]);

  const play = () => {
    if (still) return;
    const length = LENGTH[name];
    clock.setValue(0);
    Animated.timing(clock, { toValue: length, duration: length, easing: evenly, useNativeDriver: true }).start(
      ({ finished }) => {
        if (finished) clock.setValue(0); // exactly as it was
      },
    );
  };
  const played = useRef(focused); // not when the app opens on it
  useEffect(() => {
    if (focused && !played.current) play(); // opened from elsewhere
    played.current = focused;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when it becomes the chosen one
  }, [focused]);

  const word = (color: string, opacity: typeof on) => (
    <Animated.Text
      allowFontScaling={false}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.85}
      style={[styles.label, { color, opacity }]}
    >
      {label}
    </Animated.Text>
  );
  return (
    <Touchable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: focused }}
      sink={0.92}
      onPress={() => {
        if (!played.current) play(); // not again on the tab that is open
        played.current = true;
        onPress(index);
      }}
      style={styles.tab}
    >
      <TabIcon name={name} clock={clock} on={on} off={off} colors={inks} />
      {/* the word in both colours, one fading into the other: a colour that changes would lay it out again every frame */}
      <View>
        {word(inks.idle, off)}
        <View style={StyleSheet.absoluteFill}>{word(inks.active, on)}</View>
      </View>
    </Touchable>
  );
});

const styles = StyleSheet.create({
  place: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: spacing.sm, alignItems: 'center' },
  // the page fades out under the bar instead of being cut off by it
  fade: { top: -spacing.lg, paddingTop: spacing.lg, paddingHorizontal: spacing.sm, alignItems: 'center' },
  shape: { width: '100%', maxWidth: WIDEST, height: HEIGHT, borderRadius: HEIGHT / 2 },
  bar: { padding: INSET - 1 }, // and 1 for the rim
  tabs: { flex: 1, flexDirection: 'row' },
  highlight: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  lens: { flex: 1, borderRadius: HEIGHT / 2 - INSET, borderCurve: 'continuous' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 2 },
  label: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 15, textAlign: 'center' },
});
