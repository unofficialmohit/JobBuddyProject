import { StyleSheet, View } from 'react-native';
import { BackBar, RadioRow, Screen, Section, SwitchRow, Text } from '@mobile/components/ui';
import { ColorCircles, PhoneColor } from '@mobile/features/appearance/ColorCircles';
import { themeOptions } from '@mobile/features/appearance/themes';
import { tx } from '@mobile/i18n';
import { leave } from '@mobile/navigation/actions';
import type { AppScreen } from '@mobile/navigation/types';
import { usePreferences } from '@mobile/store/preferences';
import { spacing } from '@mobile/theme';
import { isAdaptive, type ColorChoice } from '@mobile/theme/look';

const pick = (color: ColorChoice) => usePreferences.setState({ color });

/** Settings → Theme: light or dark, the app's colour, and black instead of dark grey. All of it applies at once. */
export function ThemeScreen({ navigation }: AppScreen<'Theme'>) {
  const { theme, color, black, setTheme } = usePreferences();
  return (
    <Screen header={<BackBar title={tx('settingsScreen.theme')} onBack={() => leave(navigation)} />}>
      <Section quiet title={tx('themeScreen.mode')}>
        <View accessibilityRole="radiogroup">
          {themeOptions().map(({ value, label }) => (
            <RadioRow key={value} selected={value === theme} label={label} onPress={() => setTheme(value)}>
              <Text>{label}</Text>
            </RadioRow>
          ))}
        </View>
      </Section>
      <Section quiet title={tx('themeScreen.color')}>
        <View style={styles.colors}>
          <ColorCircles value={color} onChange={pick} />
          <Text>{tx(`themeScreen.colors.${color}`)}</Text>
          {isAdaptive ? (
            <>
              <PhoneColor value={color} onChange={pick} />
              <Text variant="caption" color="textDim">
                {tx('themeScreen.iconHint')}
              </Text>
            </>
          ) : null}
        </View>
      </Section>
      <View style={styles.apart}>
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
  colors: { paddingTop: spacing.xs, gap: spacing.xs },
  apart: { marginTop: spacing.xl },
});
