import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Check, ChevronDown } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Field } from '@mobile/components/ui/Field';
import { Text } from '@mobile/components/ui/Text';
import { tx } from '@mobile/i18n';
import { radius, spacing, TOUCH, useTheme } from '@mobile/theme';

export type Option<T extends string> = { value: T; label: string };

/** One choice from a list, picked in a bottom sheet (long lists such as time zones scroll). */
export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
  hint,
  error,
}: {
  label: string;
  value: T | undefined;
  options: Option<T>[];
  onChange: (v: T) => void;
  hint?: string;
  error?: string;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const current = options.find(o => o.value === value);
  return (
    <Field label={label} hint={hint} error={error}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label ?? tx('common.none')}`}
        onPress={() => setOpen(true)}
        style={[styles.box, { borderColor: error ? colors.danger : colors.input, backgroundColor: colors.card }]}
      >
        <Text style={styles.flex} numberOfLines={1} color={current ? 'text' : 'textDim'}>
          {current?.label ?? tx('common.choose')}
        </Text>
        <ChevronDown size={20} color={colors.textDim} />
      </Pressable>
      <Modal
        visible={open}
        transparent
        animationType="slide"
        onRequestClose={() => setOpen(false)}
        statusBarTranslucent
        navigationBarTranslucent
      >
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessibilityLabel={tx('common.close')} />
        <View style={[styles.sheet, { backgroundColor: colors.card, paddingBottom: insets.bottom + spacing.sm }]}>
          <Text variant="heading" style={styles.sheetTitle}>
            {label}
          </Text>
          <FlatList
            data={options}
            keyExtractor={o => o.value}
            // short lists open at the top; long ones (time zones) bring the choice into view with a few rows above it
            initialScrollIndex={options.length > 8 ? Math.max(0, options.findIndex(o => o.value === value) - 3) : 0}
            getItemLayout={(_, index) => ({ length: TOUCH, offset: TOUCH * index, index })}
            renderItem={({ item }) => {
              const on = item.value === value;
              return (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    onChange(item.value);
                    setOpen(false);
                  }}
                  android_ripple={{ color: colors.muted }}
                  style={styles.option}
                >
                  <Text style={styles.flex} variant={on ? 'bodyMedium' : 'body'}>
                    {item.label}
                  </Text>
                  {on ? <Check size={20} color={colors.primary} /> : null}
                </Pressable>
              );
            }}
          />
        </View>
      </Modal>
    </Field>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  box: {
    minHeight: TOUCH,
    borderWidth: 1,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    gap: spacing.xs,
  },
  backdrop: { flex: 1, backgroundColor: '#00000066' },
  sheet: { maxHeight: '70%', borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, paddingTop: spacing.md },
  sheetTitle: { paddingHorizontal: spacing.md, paddingBottom: spacing.xs },
  option: { height: TOUCH, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md },
});
