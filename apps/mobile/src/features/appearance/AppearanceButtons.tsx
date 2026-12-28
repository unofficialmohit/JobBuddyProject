import { StyleSheet, View } from 'react-native';
import { MenuButton, Text } from '@mobile/components/ui';
import { themeOptions } from '@mobile/features/appearance/themes';
import { tx, useLanguage } from '@mobile/i18n';
import { LANGUAGES, type Language } from '@mobile/i18n/languages';
import { usePreferences, type ThemeChoice } from '@mobile/store/preferences';
import { radius, spacing, useTheme } from '@mobile/theme';

/** Pick the app's language, or follow the phone's. The icon is the current language in its own letters. */
function LanguageButton() {
  const { colors } = useTheme();
  const chosen = usePreferences(s => s.language);
  const language = useLanguage();
  return (
    <MenuButton<Language | 'device'>
      label={tx('settingsScreen.language')}
      value={chosen ?? 'device'}
      options={[
        { value: 'device', label: tx('settingsScreen.languageDevice') },
        ...LANGUAGES.map(l => ({ value: l.code, label: l.name })),
      ]}
      onChange={v => usePreferences.setState({ language: v === 'device' ? null : v })}
    >
      <View style={[styles.mark, { borderColor: colors.textDim }]}>
        <Text variant="caption" color="textDim" maxFontSizeMultiplier={1} style={styles.letters}>
          {LANGUAGES.find(l => l.code === language)?.mark}
        </Text>
      </View>
    </MenuButton>
  );
}

/** Light, dark, or follow the phone. Takes effect at once. */
function ThemeButton() {
  const { colors } = useTheme();
  const theme = usePreferences(s => s.theme);
  const setTheme = usePreferences(s => s.setTheme);
  const options = themeOptions();
  const Icon = (options.find(o => o.value === theme) ?? options[0]).icon;
  return (
    <MenuButton<ThemeChoice> label={tx('settingsScreen.theme')} value={theme} options={options} onChange={setTheme}>
      <Icon size={22} color={colors.textDim} />
    </MenuButton>
  );
}

/** The two icons for the right side of a header: language and theme. */
export const AppearanceButtons = () => (
  <View style={styles.row}>
    <LanguageButton />
    <ThemeButton />
  </View>
);

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  mark: {
    minWidth: 28,
    height: 26,
    paddingHorizontal: spacing.xxs,
    borderWidth: 1.5,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letters: { fontWeight: '600', lineHeight: 20 },
});
