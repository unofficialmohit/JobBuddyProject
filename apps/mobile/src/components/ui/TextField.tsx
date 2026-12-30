import { forwardRef, useState, type ComponentRef } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { Eye, EyeOff, X } from 'lucide-react-native';
import { Field } from '@mobile/components/ui/Field';
import { Text } from '@mobile/components/ui/Text';
import { Touchable } from '@mobile/components/ui/Touchable';
import { tx } from '@mobile/i18n';
import { fonts, radius, spacing, TOUCH, useTheme } from '@mobile/theme';

type Props = TextInputProps & {
  label?: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  secret?: boolean;
  suffix?: string;
  /** shows an × at the end while there is text; tapping it empties the field */
  clearable?: boolean;
};

export const TextField = forwardRef<ComponentRef<typeof TextInput>, Props>(function TextField(
  { label, hint, error, optional, secret, suffix, clearable, multiline, style, ...input },
  ref,
) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  return (
    <Field label={label} hint={hint} error={error} optional={optional}>
      <View
        style={[
          styles.box,
          { borderColor: error ? colors.danger : focused ? colors.ring : colors.input, backgroundColor: colors.card },
          // a soft ring around the box: the text inside does not shift as a thicker border would make it
          focused && { boxShadow: `0 0 0 3px ${error ? colors.danger : colors.ring}33` },
          multiline && styles.multi,
        ]}
      >
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          placeholderTextColor={colors.textDim}
          selectionColor={colors.ring}
          cursorColor={colors.primary}
          secureTextEntry={secret && !shown}
          multiline={multiline}
          textAlignVertical={multiline ? 'top' : 'center'}
          maxFontSizeMultiplier={1.6}
          {...input}
          onFocus={e => {
            setFocused(true);
            input.onFocus?.(e);
          }}
          onBlur={e => {
            setFocused(false);
            input.onBlur?.(e);
          }}
          style={[styles.input, { color: colors.text }, multiline && styles.multiInput, style]}
        />
        {suffix ? (
          <Text variant="small" color="textDim" style={styles.suffix}>
            {suffix}
          </Text>
        ) : null}
        {clearable && input.value ? (
          <Touchable
            accessibilityRole="button"
            accessibilityLabel={tx('common.clearText')}
            onPress={() => input.onChangeText?.('')}
            hitSlop={12}
            style={styles.clear}
          >
            <X size={20} color={colors.textDim} />
          </Touchable>
        ) : null}
        {secret ? (
          <Touchable
            accessibilityRole="button"
            accessibilityLabel={shown ? tx('common.hidePassword') : tx('common.showPassword')}
            onPress={() => setShown(v => !v)}
            hitSlop={8}
            style={styles.eye}
          >
            {shown ? <EyeOff size={20} color={colors.textDim} /> : <Eye size={20} color={colors.textDim} />}
          </Touchable>
        ) : null}
      </View>
    </Field>
  );
});

const styles = StyleSheet.create({
  box: {
    minHeight: TOUCH,
    borderWidth: 1,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
  },
  multi: { alignItems: 'flex-start' },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 16, paddingHorizontal: spacing.sm, paddingVertical: 10 },
  multiInput: { minHeight: 160, paddingTop: spacing.sm },
  suffix: { paddingRight: spacing.sm },
  // no fixed height, so the field keeps the same height with or without the ×
  clear: { paddingHorizontal: spacing.sm, alignSelf: 'center' },
  eye: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
});
