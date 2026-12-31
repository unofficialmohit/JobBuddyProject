import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Animated, Platform, StatusBar, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { G, Path } from 'react-native-svg';
import { things, wallpaper } from '@mobile/app/splashArt';
import {
  caseGives,
  caseHops,
  caseLeaves,
  flies,
  flightSpan,
  frontHops,
  frontOpens,
  HOP,
  HOP_SPAN,
  LEAVES,
  PLAYED,
  sheetLeaves,
  SHUT,
  WALL_SPAN,
  wallLeaves,
  wallOpens,
  wordGives,
} from '@mobile/app/splashMotion';
import { useSplashBrand } from '@mobile/theme';
import { brandMark } from '@mobile/theme/brandMark';
import { onceSteady } from '@mobile/theme/motion';
import { acts } from '@mobile/theme/poses';

/**
 * As large as the phone's own start-up screen draws it, so nobody sees one take over from the other. From Android 12 on
 * that is 288, because the logo has no background of its own there; the launch screens we drew ourselves use 240.
 */
const MARK = Platform.OS === 'android' && Platform.Version >= 31 ? 288 : 240;
const UNIT = 1024 / MARK; // the logo is drawn on 1024
const THING = 40;
/** The front of the case turns on its lower edge. That edge is the middle of its box, the point a view turns around. */
const HINGE = (576 + brandMark.offsetY) / UNIT;
const FRONT = 0.3 * MARK; // from the hinge to the upper edge of its box

const evenly = (t: number) => t;
const run = (clock: Animated.Value, length: number) =>
  Animated.timing(clock, { toValue: length, duration: length, easing: evenly, useNativeDriver: true });

/** Every movement as a style. All of it is `opacity` and `transform`, played by the phone while the app starts. */
function makeScene(play: Animated.Value, wait: Animated.Value, leave: Animated.Value, reduce: boolean) {
  const sheet = acts(leave, LEAVES, sheetLeaves);
  const flights = things.map((thing, i) => acts(play, flightSpan(i), flies(thing, i)));
  const wall = acts(play, WALL_SPAN, wallOpens);
  if (reduce) return { sheet, flights, wall, around: null, box: null, front: null, word: null };
  const leaves = acts(leave, LEAVES, caseLeaves).transform;
  return {
    sheet,
    flights,
    wall,
    around: acts(leave, LEAVES, wallLeaves),
    box: {
      transform: [...acts(play, PLAYED, caseGives).transform, ...acts(wait, HOP_SPAN, caseHops).transform, ...leaves],
    },
    front: {
      transform: [
        { perspective: 420 },
        ...acts(play, PLAYED, frontOpens).transform,
        ...acts(wait, HOP_SPAN, frontHops).transform,
      ],
    },
    word: { transform: [...acts(play, PLAYED, wordGives).transform, ...leaves] },
  };
}

/**
 * Picks up exactly where the native splash leaves off. The briefcase opens, letters and applications fly out and become
 * part of the wallpaper, and it snaps shut. If the app needs longer it hops now and then; when the app is ready it hops
 * a last time, and the sheet opens onto the first screen. With reduced motion it only fades.
 */
export function Splash({
  done,
  onGone,
  footer,
  urgent = false,
}: {
  done: boolean;
  onGone: () => void;
  /** Words under the mark: shown once the wait is noticeable, or at once when urgent (a failure). */
  footer?: ReactNode;
  urgent?: boolean;
}) {
  const { ground, paper, bright } = useSplashBrand();
  const reduce = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const [play] = useState(() => new Animated.Value(reduce ? PLAYED : 0));
  const [wait] = useState(() => new Animated.Value(0));
  const [leave] = useState(() => new Animated.Value(0));
  const scene = useMemo(() => makeScene(play, wait, leave, reduce), [play, wait, leave, reduce]);
  const [shut, setShut] = useState(reduce);
  const [waiting, setWaiting] = useState(false);
  const leaving = done && shut;

  useEffect(() => {
    const timers = [setTimeout(() => setWaiting(true), 1200)];
    const hops = Animated.loop(run(wait, HOP));
    if (!reduce)
      onceSteady(() => {
        run(play, PLAYED).start();
        timers.push(
          setTimeout(() => setShut(true), SHUT),
          setTimeout(() => hops.start(), HOP),
        );
      });
    return () => {
      timers.forEach(clearTimeout);
      hops.stop();
    };
  }, [play, reduce, wait]);

  useEffect(() => {
    // the first page is being built right now: leave once that is done, or the last hop would stutter
    if (leaving) onceSteady(() => run(leave, LEAVES).start(onGone));
  }, [leave, leaving, onGone]);

  const grow = Math.max(1, width / wallpaper.width, height / wallpaper.height); // tablets
  const [w, h] = [width / grow, height / grow];
  const middle = { left: width / 2, top: height / 2 };
  const line = { fill: 'none', stroke: paper, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

  return (
    <Animated.View
      pointerEvents={leaving ? 'none' : 'auto'}
      style={[StyleSheet.absoluteFill, { backgroundColor: ground }, scene.sheet]}
    >
      <StatusBar barStyle={bright ? 'dark-content' : 'light-content'} />
      <Animated.View style={[StyleSheet.absoluteFill, scene.around]}>
        <Animated.View style={[StyleSheet.absoluteFill, scene.wall]}>
          <Svg width={width} height={height} viewBox={`${-w / 2} ${-h / 2} ${w} ${h}`}>
            <Path d={wallpaper.d} {...line} strokeWidth={1.6} strokeOpacity={0.13} />
          </Svg>
        </Animated.View>
      </Animated.View>
      <Animated.View style={[styles.mark, middle, scene.box]}>
        <Svg width={MARK} height={MARK} viewBox="0 0 1024 1024">
          <G y={brandMark.offsetY}>
            <Path d={brandMark.handle} fill="none" stroke={paper} strokeWidth={34} strokeLinecap="round" />
            <Path d={brandMark.inside} fill={paper} fillOpacity={0.55} />
          </G>
        </Svg>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, scene.around]}>
        <View style={[styles.things, middle, { transform: [{ scale: grow }] }]}>
          {things.map((thing, i) =>
            // the lower ones lie where a failure is explained
            urgent && thing.y > 0 ? null : (
              <Animated.View key={i} style={[styles.thing, scene.flights[i]]}>
                <Svg width={THING} height={THING} viewBox="0 0 24 24">
                  <Path d={thing.d} {...line} strokeWidth={1.5} />
                </Svg>
              </Animated.View>
            ),
          )}
        </View>
      </Animated.View>
      <Animated.View style={[styles.mark, middle, scene.box]}>
        <Animated.View style={[styles.front, scene.front]}>
          <Svg
            width={MARK}
            height={2 * FRONT}
            viewBox={`0 ${(HINGE - FRONT) * UNIT - brandMark.offsetY} 1024 ${2 * FRONT * UNIT}`}
          >
            <Path d={brandMark.body} fill={paper} />
            <Path d={brandMark.smile} fill="none" stroke={ground} strokeWidth={34} strokeLinecap="round" />
          </Svg>
        </Animated.View>
      </Animated.View>
      <Animated.View style={[styles.mark, middle, scene.word]}>
        <Svg width={MARK} height={MARK} viewBox="0 0 1024 1024">
          <G y={brandMark.offsetY}>
            <Path d={brandMark.text} fill={paper} />
          </G>
        </Svg>
      </Animated.View>
      {(waiting || urgent) && footer ? (
        <View style={[styles.footer, { top: height / 2 + MARK / 2 }]}>{footer}</View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  mark: { position: 'absolute', width: MARK, height: MARK, marginLeft: -MARK / 2, marginTop: -MARK / 2 },
  front: { position: 'absolute', top: HINGE - FRONT, width: MARK, height: 2 * FRONT },
  things: { position: 'absolute', width: 0, height: 0 },
  thing: { position: 'absolute', left: -THING / 2, top: -THING / 2, width: THING, height: THING },
  footer: { position: 'absolute', left: 24, right: 24, alignItems: 'center', gap: 12 },
});
