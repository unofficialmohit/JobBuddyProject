import { StyleSheet, View } from 'react-native';
import { RadioRow, Screen, Section, SwitchRow, Text } from '@mobile/components/ui';
import { themeOptions } from '@mobile/features/appearance/themes';
import { BackBar } from '@mobile/features/settings/parts/BackBar';
import { tx } from '@mobile/i18n';
import { leave } from '@mobile/navigation/actions';
import type { AppScreen } from '@mobile/navigation/types';
import { usePreferences } from '@mobile/store/preferences';
import { radius, spacing, useTheme } from '@mobile/theme';
import { hasPhoneColors, lookOf, type ColorChoice } from '@mobile/theme/look';

/** Settings → Theme: light or dark, the app's colour, and black instead of dark grey. All of it applies at once. */
export function ThemeScreen({ navigation }: AppScreen<'Theme'>) {
  const { colors, dark } = useTheme();
  const { theme, color, black, setTheme } = usePreferences();
  const choices: { value: ColorChoice; label: string; hint?: string }[] = [
    { value: 'green', label: tx('themeScreen.green') },
    { value: 'phone', label: tx('themeScreen.phone'), hint: tx('themeScreen.phoneHint') },
  ];

  return (
    <Screen header={<BackBar title={tx('settingsScreen.theme')} onBack={() => leave(navigation)} />}>
      <Section title={tx('themeScreen.mode')}>
        <View style={styles.list}>
          {themeOptions().map(({ value, label, icon: Icon }) => (
            <RadioRow key={value} selected={value === theme} label={label} onPress={() => setTheme(value)}>
              <View style={styles.choice}>
                <Text variant="bodyMedium" style={styles.flex}>
                  {label}
                </Text>
                <Icon size={22} color={colors.textDim} />
              </View>
            </RadioRow>
          ))}
        </View>
      </Section>
      {hasPhoneColors ? (
        <Section title={tx('themeScreen.color')}>
          <View style={styles.list}>
            {choices.map(({ value, label, hint }) => (
              <RadioRow
                key={value}
                selected={value === color}
                label={hint ? `${label}. ${hint}` : label}
                onPress={() => usePreferences.setState({ color: value })}
              >
                <View style={styles.choice}>
                  <View style={styles.flex}>
                    <Text variant="bodyMedium">{label}</Text>
                    {hint ? (
                      <Text variant="caption" color="textDim">
                        {hint}
                      </Text>
                    ) : null}
                  </View>
                  <View style={[styles.swatch, { backgroundColor: lookOf(value)[dark ? 'dark' : 'light'].primary }]} />
                </View>
              </RadioRow>
            ))}
          </View>
        </Section>
      ) : null}
      <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.card }]}>
        <SwitchRow
          label={tx('themeScreen.black')}
          hint={tx('themeScreen.blackHint')}
          value={black}
          onChange={on => usePreferences.setState({ black: on })}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  list: { gap: spacing.xs },
  choice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  swatch: { width: 22, height: 22, borderRadius: radius.pill },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    padding: spacing.md,
    marginTop: spacing.xl,
  },
});
