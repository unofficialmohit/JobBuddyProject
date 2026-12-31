import { memo, useMemo, type ReactNode } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { Circle, G, Path, Svg } from 'react-native-svg';
import {
  CASE,
  caseSwing,
  FLOOR,
  GEAR,
  gearTurn,
  HANDLE,
  LENGTH,
  letterDrop,
  PAGE,
  PAGE_FULL,
  PLANE,
  planeFlight,
  TICK,
  tickDrawn,
  tickNod,
  TRAY,
  trayDip,
  trayFloor,
} from '@jobbuddy/shared/motion';
import type { TabParams } from '@mobile/navigation/types';
import { acts, follow } from '@mobile/theme/poses';

const SIZE = 24;

type Shared = {
  /** ms since the tap that plays it; 0 at rest */
  clock: Animated.Value;
  /** 0 outline, 1 filled; `off` is the other way round */
  on: Animated.AnimatedInterpolation<number>;
  off: Animated.AnimatedInterpolation<number>;
  /** the outline; the filled shape; the ground it stands on, for the lines cut out of it */
  colors: { idle: string; active: string; ground: string };
};

/**
 * One moving part of an icon, as an outline and filled, one fading into the other. The pictures stay as they are and
 * only their views move, which costs next to nothing.
 */
function Part({
  on,
  off,
  moves,
  pivot = [12, 12],
  idle,
  active,
}: Pick<Shared, 'on' | 'off'> & {
  /** from `acts`; nothing: it stands still */
  moves?: ReturnType<typeof acts>;
  pivot?: [x: number, y: number];
  idle: ReactNode;
  active: ReactNode;
}) {
  return (
    <Animated.View style={[styles.part, { transformOrigin: [...pivot, 0] }, moves]}>
      <Animated.View style={[styles.part, { opacity: off }]}>{idle}</Animated.View>
      <Animated.View style={[styles.part, { opacity: on }]}>{active}</Animated.View>
    </Animated.View>
  );
}

/** Lines, and with `fill` the shapes they go round. */
const Picture = ({ color, fill = false, children }: { color: string; fill?: boolean; children: ReactNode }) => (
  <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24">
    <G fill={fill ? color : 'none'} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      {children}
    </G>
  </Svg>
);

function JobsIcon({ clock, on, off, colors }: Shared) {
  const moves = useMemo(() => acts(clock, LENGTH.Jobs, caseSwing), [clock]);
  return (
    <Part
      on={on}
      off={off}
      moves={moves}
      pivot={[12, 3]}
      idle={
        <Picture color={colors.idle}>
          <Path d={HANDLE} />
          <Path d={CASE} />
          <Path d="M3 13L21 13" strokeLinecap="butt" />
        </Picture>
      }
      active={
        <Picture color={colors.active} fill>
          <Path d={HANDLE} fill="none" />
          <Path d={CASE} />
          <Path d="M2 13L22 13" stroke={colors.ground} strokeLinecap="butt" />
        </Picture>
      }
    />
  );
}

function ReviewIcon({ clock, on, off, colors }: Shared) {
  const [tray, drop, floor] = useMemo(
    () => [trayDip, letterDrop, trayFloor].map(pose => acts(clock, LENGTH.Review, pose)),
    [clock],
  );
  const letter = 'M9.75 12.25L14.25 12.25';
  return (
    <>
      <Part
        on={on}
        off={off}
        moves={tray}
        idle={
          <Picture color={colors.idle}>
            <Path d={TRAY} />
          </Picture>
        }
        active={
          <Picture color={colors.active} fill>
            <Path d={TRAY} />
          </Picture>
        }
      />
      <Part
        on={on}
        off={off}
        moves={drop}
        idle={
          <Picture color={colors.idle}>
            <Path d={letter} />
          </Picture>
        }
        active={
          <Picture color={colors.ground}>
            <Path d={letter} />
          </Picture>
        }
      />
      <Part
        on={on}
        off={off}
        moves={floor}
        idle={
          <Picture color={colors.idle}>
            <Path d={FLOOR} strokeLinecap="butt" />
          </Picture>
        }
        active={
          <Picture color={colors.ground}>
            <Path d={FLOOR} />
          </Picture>
        }
      />
    </>
  );
}

function OutboxIcon({ clock, on, off, colors }: Shared) {
  const moves = useMemo(() => acts(clock, LENGTH.Outbox, planeFlight), [clock]);
  return (
    <Part
      on={on}
      off={off}
      moves={moves}
      idle={
        <Picture color={colors.idle}>
          <Path d={PLANE} />
          <Path d="M10.34 13.66L17.193 6.807" />
        </Picture>
      }
      active={
        <Picture color={colors.active} fill>
          <Path d={PLANE} />
          <Path d="M11.2 12.8L16.6 7.4" stroke={colors.ground} />
        </Picture>
      }
    />
  );
}

const Dots = ({ color, y }: { color: string; y: number }) => (
  <G fill={color} stroke="none">
    <Circle cx={7.5} cy={12.3 + y} r={1.12} />
    <Circle cx={12} cy={12.3 + y} r={1.12} />
    <Circle cx={7.5} cy={16.7 + y} r={1.12} />
  </G>
);

function TodayIcon({ clock, on, off, colors }: Shared) {
  const nod = useMemo(() => acts(clock, LENGTH.Today, tickNod), [clock]);
  return (
    <>
      <Part
        on={on}
        off={off}
        idle={
          <Picture color={colors.idle}>
            <Path d={PAGE} />
            <Path d="M3 8L21 8" strokeLinecap="butt" />
            <Dots color={colors.idle} y={0} />
          </Picture>
        }
        active={
          <Picture color={colors.active} fill>
            <Path d={PAGE_FULL} />
            <Dots color={colors.ground} y={-2.5} />
          </Picture>
        }
      />
      <Part
        on={on}
        off={off}
        moves={nod}
        pivot={[17, 20]}
        idle={<Tick clock={clock} color={colors.idle} />}
        active={<Tick clock={clock} color={colors.active} />}
      />
    </>
  );
}

const TICK_WIDTH = 10; // from its short end, on the left, to its long one

/** The tick writes itself: it goes from left to right, so a window that opens that way shows as much as is written. */
function Tick({ clock, color }: Pick<Shared, 'clock'> & { color: string }) {
  const [shut, back] = useMemo(() => {
    const hidden = (ms: number) => TICK_WIDTH * (1 - tickDrawn(ms));
    return [follow(clock, LENGTH.Today, ms => -hidden(ms)), follow(clock, LENGTH.Today, hidden)];
  }, [clock]);
  return (
    <Animated.View style={[styles.window, { transform: [{ translateX: shut }] }]}>
      <Animated.View style={{ transform: [{ translateX: back }] }}>
        <Picture color={color}>
          <Path d={TICK} />
        </Picture>
      </Animated.View>
    </Animated.View>
  );
}

function SettingsIcon({ clock, on, off, colors }: Shared) {
  const moves = useMemo(() => acts(clock, LENGTH.Settings, gearTurn), [clock]);
  return (
    <Part
      on={on}
      off={off}
      moves={moves}
      idle={
        <Picture color={colors.idle}>
          <Path d={GEAR} />
          <Circle cx={12} cy={12} r={2.875} />
        </Picture>
      }
      active={
        <Picture color={colors.active} fill>
          <Path d={GEAR} />
          <Circle cx={12} cy={12} r={3.4} fill={colors.ground} stroke="none" />
        </Picture>
      }
    />
  );
}

const ICON = {
  Jobs: JobsIcon,
  Review: ReviewIcon,
  Outbox: OutboxIcon,
  Today: TodayIcon,
  Settings: SettingsIcon,
} satisfies Record<keyof TabParams, unknown>;

/** The icon of a tab: an outline that fills in when its tab is chosen, and then plays its own small scene. */
export const TabIcon = memo(function TabIcon({ name, ...shared }: Shared & { name: keyof TabParams }) {
  const Icon = ICON[name];
  return (
    <View style={styles.icon}>
      <Icon {...shared} />
    </View>
  );
});

const styles = StyleSheet.create({
  icon: { width: SIZE, height: SIZE },
  part: { position: 'absolute', width: SIZE, height: SIZE },
  window: { width: SIZE, height: SIZE, overflow: 'hidden' },
});
