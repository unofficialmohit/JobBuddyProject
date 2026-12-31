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
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { ROUND } from '@mobile/components/ui/Button';
import { Glass, PressableGlass, useRealGlass } from '@mobile/components/ui/Glass';
import { Text } from '@mobile/components/ui/Text';
import { Touchable } from '@mobile/components/ui/Touchable';
import { tx } from '@mobile/i18n';
import { haptics } from '@mobile/lib/haptics';
import { radius, spacing, TOUCH, useTheme } from '@mobile/theme';
import { curve, duration, onceSteady } from '@mobile/theme/motion';

export type MenuOption<T extends string> = { value: T; label: string; icon?: LucideIcon };

/** A round button at the right end of a header that opens a short list of choices, which grows out of it. */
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
  const real = useRealGlass();
  const button = useRef<ComponentRef<typeof View>>(null);
  const [at, setAt] = useState<{ top: number; right: number } | null>(null); // null once it is out of sight
  const shown = useSharedValue(0); // 0 hidden, 1 open
  const closing = useSharedValue(false);
  const current = options.find(o => o.value === value);

  const open = () =>
    button.current?.measure((_x, _y, width, height, pageX, pageY) => {
      closing.set(false);
      setAt({ top: pageY + height + spacing.xs, right: Math.max(spacing.xs, screen.width - pageX - width) });
    });
  // a fade is fine with reduced motion, so it always runs; only the growing is left out then
  const fade = { easing: curve.out, reduceMotion: ReduceMotion.Never };
  const close = () => {
    closing.set(true);
    shown.set(withTiming(0, { ...fade, duration: duration.press }, () => scheduleOnRN(setAt, null)));
  };
  const appear = () =>
    scheduleOnUI(() => {
      onceSteady(() => {
        if (!closing.get()) shown.set(withTiming(1, { ...fade, duration: duration.small }));
      });
    });
  const menuStyle = useAnimatedStyle(() => {
    const to = shown.get();
    // real glass is not drawn while it is see-through, so it only grows (with reduced motion it is just there)
    if (real) return { transform: [{ scale: Math.max(0.01, reduce ? Math.round(to) : to) }] };
    return { opacity: to, transform: [{ scale: reduce ? 1 : 0.95 + 0.05 * to }] };
  });

  return (
    <>
      <View ref={button} collapsable={false}>
        <PressableGlass
          accessibilityRole="button"
          accessibilityLabel={current ? `${label}: ${current.label}` : label}
          accessibilityState={{ expanded: at !== null }}
          onPress={open}
          {...ROUND}
        >
          {children}
        </PressableGlass>
      </View>
      <Modal
        visible={at !== null}
        transparent
        animationType="none"
        onRequestClose={close}
        onShow={appear}
        statusBarTranslucent
        navigationBarTranslucent
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel={tx('common.close')} />
        {at ? (
          <Animated.View
            style={[styles.menu, at, { maxHeight: screen.height - at.top - insets.bottom - spacing.md }, menuStyle]}
          >
            <Glass kind="menu" style={[StyleSheet.absoluteFill, styles.pane]} />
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
                    pressedColor={colors.muted}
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
  menu: { position: 'absolute', minWidth: 200, maxWidth: 300, transformOrigin: 'top right' },
  pane: { borderRadius: radius.lg },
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
