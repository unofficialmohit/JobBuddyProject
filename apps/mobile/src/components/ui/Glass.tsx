import { createContext, useContext, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import { isLiquidGlassSupported, LiquidGlassContainerView, LiquidGlassView } from '@callstack/liquid-glass';
import { Touchable, type TouchableProps } from '@mobile/components/ui/Touchable';
import { useTheme } from '@mobile/theme';
import { drawnGlass, litGlass, realGlass, type GlassKind } from '@mobile/theme/glass';

const OnPane = createContext(false);
const InGroup = createContext(false);

/**
 * Around what lies on a sheet, which is glass itself: glass on glass turns to fog, so in here it is drawn. The button
 * that opened the sheet may stand in a group; what is on the sheet does not.
 */
export const PaneContent = ({ children }: { children: ReactNode }) => (
  <OnPane.Provider value>
    <InGroup.Provider value={false}>{children}</InGroup.Provider>
  </OnPane.Provider>
);

/** The phone draws the glass itself (iOS 26 and later) and lets it grow and shimmer under a finger. */
export const useRealGlass = () => !useContext(OnPane) && isLiquidGlassSupported;
/** Among buttons that stand side by side: there each of them is a piece of glass. */
export const useInGlassGroup = () => useContext(InGroup);

type GlassProps = ViewProps & {
  kind?: GlassKind;
  /** colours the glass: the main button, a choice that is picked; '#rrggbb' */
  tint?: string;
  /** the phone's own glass moves under the finger; `PressableGlass` sets it */
  interactive?: boolean;
};

/**
 * Takes the place of the `View` around something and makes it glass: the phone's own where there is one, drawn
 * elsewhere (theme/glass.ts). The shape comes from `style`. For things to press or type in and for what floats above
 * the page; never for rows or text, and not in the rows of a long list.
 */
export function Glass({ kind = 'control', tint, interactive = false, style, children, ...view }: GlassProps) {
  const { colors, dark } = useTheme();
  if (useRealGlass()) {
    const real = realGlass(kind, colors, tint);
    return (
      <LiquidGlassView
        {...view}
        interactive={interactive}
        tintColor={real.tint}
        colorScheme={dark ? 'dark' : 'light'}
        style={[styles.glass, real.style, style]}
      >
        {children}
      </LiquidGlassView>
    );
  }
  return (
    <View {...view} style={[styles.glass, drawnGlass(kind, colors, dark, tint), style]}>
      {children}
    </View>
  );
}

/**
 * Buttons side by side. Their real glass is drawn together, so two that come close flow into each other. Every `Button`
 * and `IconButton` in it is glass and reacts to the finger, also those that are bare words or a bare icon on their own.
 */
export function GlassGroup({ children, ...view }: ViewProps) {
  const nested = useInGlassGroup();
  const inside = <InGroup.Provider value>{children}</InGroup.Provider>;
  // closer together than the gap between buttons, so they stay apart until one grows
  if (useRealGlass() && !nested)
    return (
      <LiquidGlassContainerView {...view} spacing={6}>
        {inside}
      </LiquidGlassContainerView>
    );
  return <View {...view}>{inside}</View>;
}

/**
 * A piece of glass to press. It swells and lights up under the finger and springs back: the phone does that for its own
 * glass, we do it for the drawn one, which is a single view (a page has many buttons). `style` places it on the page,
 * `glassStyle` is its size and what is inside.
 */
export function PressableGlass({
  tint,
  corner,
  glassStyle,
  style,
  sink = 1.03,
  children,
  ...rest
}: Omit<TouchableProps, 'pressedColor'> & {
  tint?: string;
  corner: number;
  glassStyle?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { colors, dark } = useTheme();
  const shape = { borderRadius: corner };
  if (useRealGlass())
    return (
      <Touchable {...rest} sink={1} style={style}>
        {/* never `flexGrow` here: in a strip that scrolls sideways there is no end to how tall it may grow */}
        <Glass interactive={!rest.disabled} tint={tint} style={[shape, glassStyle]}>
          {children}
        </Glass>
      </Touchable>
    );
  return (
    <Touchable
      {...rest}
      sink={sink}
      pressedColor={litGlass(colors, dark, tint)}
      style={[styles.glass, drawnGlass('control', colors, dark, tint), shape, glassStyle, style]}
    >
      {children}
    </Touchable>
  );
}

const styles = StyleSheet.create({ glass: { borderWidth: 1, borderCurve: 'continuous' } });
