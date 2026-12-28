import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Check, type LucideIcon } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@mobile/components/ui/Text';
import { tx } from '@mobile/i18n';
import { radius, spacing, TOUCH, useTheme } from '@mobile/theme';

export type MenuOption<T extends string> = { value: T; label: string; icon?: LucideIcon };

/** An icon at the right end of a header that opens a short list of choices right below it. */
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
  const button = useRef<ComponentRef<typeof View>>(null);
  const [at, setAt] = useState<{ top: number; right: number } | null>(null); // null while closed
  const current = options.find(o => o.value === value);

  const open = () =>
    button.current?.measure((_x, _y, width, height, pageX, pageY) =>
      setAt({ top: pageY + height, right: Math.max(spacing.xs, screen.width - pageX - width) }),
    );
  const close = () => setAt(null);

  return (
    <>
      <Pressable
        ref={button}
        collapsable={false}
        accessibilityRole="button"
        accessibilityLabel={current ? `${label}: ${current.label}` : label}
        accessibilityState={{ expanded: at !== null }}
        onPress={open}
        android_ripple={{ color: colors.muted, borderless: true, radius: TOUCH / 2 }}
        style={styles.button}
      >
        {children}
      </Pressable>
      <Modal
        visible={at !== null}
        transparent
        animationType="fade"
        onRequestClose={close}
        statusBarTranslucent
        navigationBarTranslucent
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel={tx('common.close')} />
        {at ? (
          <View
            style={[
              styles.menu,
              at,
              {
                maxHeight: screen.height - at.top - insets.bottom - spacing.md,
                backgroundColor: colors.card,
                borderColor: colors.border,
              },
            ]}
          >
            <ScrollView bounces={false} contentContainerStyle={styles.options}>
              {options.map(({ value: v, label: name, icon: Icon }) => {
                const on = v === value;
                return (
                  <Pressable
                    key={v}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    onPress={() => {
                      close();
                      onChange(v);
                    }}
                    android_ripple={{ color: colors.muted }}
                    style={styles.option}
                  >
                    {Icon ? <Icon size={20} color={on ? colors.primary : colors.textDim} /> : null}
                    <Text style={styles.flex} variant={on ? 'bodyMedium' : 'body'}>
                      {name}
                    </Text>
                    {on ? <Check size={20} color={colors.primary} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flexShrink: 1, flexGrow: 1 },
  button: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  menu: {
    position: 'absolute',
    minWidth: 200,
    maxWidth: 300,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    boxShadow: '0 6px 20px rgba(0, 0, 0, 0.18)',
  },
  options: { paddingVertical: spacing.xs },
  option: {
    minHeight: TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
});
