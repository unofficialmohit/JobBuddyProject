import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Check, type LucideIcon } from '@mobile/components/ui/icons';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { Text } from '@mobile/components/ui/Text';
import { Touchable } from '@mobile/components/ui/Touchable';
import { tx } from '@mobile/i18n';
import { haptics } from '@mobile/lib/haptics';
import { radius, spacing, TOUCH, useTheme } from '@mobile/theme';
import { curve, duration } from '@mobile/theme/motion';

export type MenuOption<T extends string> = { value: T; label: string; icon?: LucideIcon };

/** An icon at the right end of a header that opens a short list of choices, which grows out of the icon. */
export function MenuButton<T extends string>({
  label,
  value,
  options,
  onChange,
  children,
}: {
  label: string;
  value: T;
  options: MenuOption<T>[];
  onChange: (v: T) => void;
  /** the icon, which shows the current choice */
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const reduce = useReducedMotion();
  const button = useRef<ComponentRef<typeof View>>(null);
  const [at, setAt] = useState<{ top: number; right: number } | null>(null); // null once it is out of sight
  const shown = useSharedValue(0); // 0 hidden, 1 open
  const closing = useRef(false);
  const current = options.find(o => o.value === value);

  const open = () =>
    button.current?.measure((_x, _y, width, height, pageX, pageY) => {
      closing.current = false;
      setAt({ top: pageY + height, right: Math.max(spacing.xs, screen.width - pageX - width) });
    });
  // a fade is fine with reduced motion, so it always runs; only the growing is left out then
  const fade = (to: 0 | 1, ms: number, done?: () => void) =>
    shown.set(
      withTiming(to, { duration: ms, easing: curve.out, reduceMotion: ReduceMotion.Never }, () => {
        if (done) scheduleOnRN(done);
      }),
    );
  const close = () => {
    closing.current = true;
    fade(0, duration.press, () => setAt(null));
  };
  // The choice can change the menu's own size (other words, a bolder line), which lays it out again while it closes:
  // that must not bring it back.
  const appear = () => {
    if (!closing.current) fade(1, duration.small);
  };
  const menuStyle = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [{ scale: reduce ? 1 : 0.95 + 0.05 * shown.get() }],
  }));

  return (
    <>
      <View ref={button} collapsable={false}>
        <Touchable
          accessibilityRole="button"
          accessibilityLabel={current ? `${label}: ${current.label}` : label}
          accessibilityState={{ expanded: at !== null }}
          onPress={open}
          sink={0.95}
          pressedStyle={{ backgroundColor: colors.muted }}
          style={styles.button}
        >
          {children}
        </Touchable>
      </View>
      <Modal
        visible={at !== null}
        transparent
        animationType="none"
        onRequestClose={close}
        statusBarTranslucent
        navigationBarTranslucent
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel={tx('common.close')} />
        {at ? (
          <Animated.View
            onLayout={appear}
            style={[
              styles.menu,
              at,
              {
                maxHeight: screen.height - at.top - insets.bottom - spacing.md,
                backgroundColor: colors.card,
                borderColor: colors.border,
              },
              menuStyle,
            ]}
          >
            <ScrollView bounces={false} contentContainerStyle={styles.options}>
              {options.map(({ value: v, label: name, icon: Icon }) => {
                const on = v === value;
                return (
                  <Touchable
                    key={v}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    onPress={() => {
                      close();
                      if (on) return;
                      haptics.selection();
                      onChange(v);
                    }}
                    sink={1}
                    pressedStyle={{ backgroundColor: colors.muted }}
                    style={styles.option}
                  >
                    {Icon ? <Icon size={20} color={on ? colors.primary : colors.textDim} /> : null}
                    <Text style={styles.flex} variant={on ? 'bodyMedium' : 'body'}>
                      {name}
                    </Text>
                    {on ? <Check size={20} color={colors.primary} /> : null}
                  </Touchable>
                );
              })}
            </ScrollView>
          </Animated.View>
        ) : null}
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flexShrink: 1, flexGrow: 1 },
  button: { width: TOUCH, height: TOUCH, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  menu: {
    position: 'absolute',
    minWidth: 200,
    maxWidth: 300,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    boxShadow: '0 12px 32px rgba(0, 0, 0, 0.18)',
    transformOrigin: 'top right',
  },
  options: { padding: spacing.xs },
  option: {
    minHeight: TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    borderCurve: 'continuous',
  },
});
