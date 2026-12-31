import { memo, useMemo, type ReactNode } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { Circle, G, Path, Svg } from 'react-native-svg';
import {
  caseSwing,
  gearTurn,
  LENGTH,
  letterDrop,
  planeFlight,
  tickDrawn,
  tickNod,
  trayDip,
  trayFloor,
} from '@mobile/navigation/tabMotion';
import type { TabParams } from '@mobile/navigation/types';
import { acts, follow } from '@mobile/theme/poses';

/*
 * The shapes come from the line set of Kubai Icons, MIT License, Copyright (c) 2026 Kubai087
 * (https://github.com/kubai087/kubai-icons). The movements are our own (tabMotion.ts).
 */
const HANDLE =
  'M9 8L9 5C9 4.47 9.211 3.961 9.586 3.586C9.961 3.211 10.47 3 11 3L13 3C13.53 3 14.039 3.211 14.414 3.586C14.789 3.961 15 4.47 15 5L15 8';
const CASE =
  'M3 13.4C3 11.171 3 9.757 3.879 8.879C4.757 8 6.171 8 8.4 8L15.6 8C17.829 8 19.243 8 20.121 8.879C21 9.757 21 11.171 21 13.4L21 15.6C21 17.829 21 19.243 20.121 20.121C19.243 21 17.829 21 15.6 21L8.4 21C6.171 21 4.757 21 3.879 20.121C3 19.243 3 17.829 3 15.6Z';
const TRAY =
  'M2 9.85C2 7.435 2 5.904 2.952 4.952C3.904 4 5.435 4 7.85 4L16.15 4C18.565 4 20.096 4 21.048 4.952C22 5.904 22 7.435 22 9.85L22 14.15C22 16.565 22 18.096 21.048 19.048C20.096 20 18.565 20 16.15 20L7.85 20C5.435 20 3.904 20 2.952 19.048C2 18.096 2 16.565 2 14.15Z';
const FLOOR = 'M2 12L6.5 12L9 16L15 16L17.5 12L22 12';
const PLANE =
  'M5.553 12.234C3.096 11.502 2.089 11.202 2.051 10.349C2.012 9.497 2.988 9.108 5.369 8.157L18.131 3.064C20.058 2.294 20.94 1.942 21.499 2.501C22.058 3.06 21.707 3.942 20.938 5.87L15.849 18.635C14.9 21.015 14.511 21.989 13.659 21.952C12.807 21.914 12.506 20.908 11.773 18.453L10.479 14.126C10.422 13.934 10.381 13.798 10.292 13.708C10.202 13.619 10.066 13.578 9.874 13.521Z';
const PAGE =
  'M12.518 21L10.2 21C7.228 21 5.343 21 4.172 19.828C3 18.657 3 16.772 3 13.8L3 10.2C3 7.228 3 5.343 4.172 4.172C5.343 3 7.228 3 10.2 3L13.8 3C16.772 3 18.657 3 19.828 4.172C21 5.343 21 7.228 21 10.2L21 12.321';
const PAGE_FULL =
  'M11.51 21L10.2 21C7.228 21 5.343 21 4.172 19.828C3 18.657 3 16.772 3 13.8L3 10.2C3 7.228 3 5.343 4.172 4.172C5.343 3 7.228 3 10.2 3L13.8 3C16.772 3 18.657 3 19.828 4.172C21 5.343 21 7.228 21 10.2L21 11.51A7.15 7.15 0 0 0 11.51 21Z';
const TICK = 'M15 18.15L16.95 20.1L21 16.1';
const GEAR =
  'M9.191 5.218C9.063 5.271 8.933 5.146 8.981 5.016L9.716 3.034C9.819 2.758 9.954 2.394 10.237 2.197C10.52 2 10.909 2 11.203 2L12.797 2C13.091 2 13.48 2 13.763 2.197C14.046 2.394 14.181 2.758 14.284 3.034L15.019 5.016C15.067 5.146 14.937 5.271 14.809 5.218L14.809 5.218C14.681 5.165 14.678 4.985 14.804 4.927L16.725 4.045C16.992 3.923 17.346 3.761 17.685 3.822C18.025 3.883 18.3 4.157 18.507 4.365L19.635 5.493C19.843 5.7 20.117 5.975 20.178 6.315C20.239 6.654 20.077 7.008 19.955 7.275L19.073 9.196C19.015 9.322 18.835 9.319 18.782 9.191L18.782 9.191C18.729 9.063 18.854 8.933 18.984 8.981L20.966 9.716C21.242 9.819 21.606 9.954 21.803 10.237C22 10.52 22 10.909 22 11.203L22 12.797C22 13.091 22 13.48 21.803 13.763C21.606 14.046 21.242 14.181 20.966 14.284L18.984 15.019C18.854 15.067 18.729 14.937 18.782 14.809L18.782 14.809C18.835 14.681 19.015 14.678 19.073 14.804L19.955 16.725C20.077 16.992 20.239 17.346 20.178 17.685C20.117 18.025 19.843 18.3 19.635 18.507L18.507 19.635C18.3 19.843 18.025 20.117 17.685 20.178C17.346 20.239 16.992 20.077 16.725 19.955L14.804 19.073C14.678 19.015 14.681 18.835 14.809 18.782L14.809 18.782C14.937 18.729 15.067 18.854 15.019 18.984L14.284 20.966C14.181 21.242 14.046 21.606 13.763 21.803C13.48 22 13.091 22 12.797 22L11.203 22C10.909 22 10.52 22 10.237 21.803C9.954 21.606 9.819 21.242 9.716 20.966L8.981 18.984C8.933 18.854 9.063 18.729 9.191 18.782L9.191 18.782C9.319 18.835 9.322 19.015 9.196 19.073L7.275 19.955C7.008 20.077 6.654 20.239 6.315 20.178C5.975 20.117 5.7 19.843 5.493 19.635L4.365 18.507C4.157 18.3 3.883 18.025 3.822 17.685C3.761 17.346 3.923 16.992 4.045 16.725L4.927 14.804C4.985 14.678 5.165 14.681 5.218 14.809L5.218 14.809C5.271 14.937 5.146 15.067 5.016 15.019L3.034 14.284C2.758 14.181 2.394 14.046 2.197 13.763C2 13.48 2 13.091 2 12.797L2 11.203C2 10.909 2 10.52 2.197 10.237C2.394 9.954 2.758 9.819 3.034 9.716L5.016 8.981C5.146 8.933 5.271 9.063 5.218 9.191L5.218 9.191C5.165 9.319 4.985 9.322 4.927 9.196L4.045 7.275C3.923 7.008 3.761 6.654 3.822 6.315C3.883 5.975 4.157 5.7 4.365 5.493L5.493 4.365C5.7 4.157 5.975 3.883 6.315 3.822C6.654 3.761 7.008 3.923 7.275 4.045L9.196 4.927C9.322 4.985 9.319 5.165 9.191 5.218Z';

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
