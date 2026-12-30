import { useEffect, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { AppLogo, Button, RadioRow, Screen, Text } from '@mobile/components/ui';
import { themeOptions } from '@mobile/features/appearance/themes';
import { tx, useLanguage } from '@mobile/i18n';
import { LANGUAGES } from '@mobile/i18n/languages';
import { usePreferences } from '@mobile/store/preferences';
import { spacing, useTheme } from '@mobile/theme';
import { greet, stepBack, stepForward } from '@mobile/theme/motion';

/** The two pages shown once, when the app is opened for the first time: language, then theme. Choices apply at once. */
export function IntroScreens() {
  const { colors } = useTheme();
  const language = useLanguage();
  const theme = usePreferences(s => s.theme);
  const { setLanguage, setTheme, finishIntro } = usePreferences.getState();
  const [page, setPage] = useState<'language' | 'theme'>('language');
  const [greeting, setGreeting] = useState(true); // until the first step is taken
  const step = page === 'theme' ? stepForward : stepBack;

  // Android's back goes from the second page to the first
  useEffect(() => {
    if (page === 'language') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setPage('language');
      return true;
    });
    return () => sub.remove();
  }, [page]);

  const toTheme = () => {
    setLanguage(language); // the one already marked counts as chosen too
    setGreeting(false);
    setPage('theme');
  };

  return (
    <Screen
      key={page} // each page starts at its top
      edges={['top', 'bottom']}
      footer={
        <View style={styles.footer}>
          {page === 'theme' ? (
            <Button variant="outline" label={tx('setup.back')} onPress={() => setPage('language')} />
          ) : null}
          <Button
            label={tx(page === 'language' ? 'intro.next' : 'intro.start')}
            onPress={page === 'language' ? toTheme : finishIntro}
            style={styles.flex}
          />
        </View>
      }
    >
      <Animated.View entering={greeting ? greet[0] : step} style={styles.head}>
        <AppLogo size={64} />
        <Text variant="title" center accessibilityRole="header">
          {tx(page === 'language' ? 'intro.languageTitle' : 'intro.themeTitle')}
        </Text>
        <Text color="textDim" center>
          {tx('intro.later')}
        </Text>
      </Animated.View>
      <Animated.View entering={greeting ? greet[1] : step} style={styles.list}>
        {page === 'language'
          ? LANGUAGES.map(l => (
              <RadioRow key={l.code} selected={l.code === language} label={l.name} onPress={() => setLanguage(l.code)}>
                <Text variant="bodyMedium">{l.name}</Text>
              </RadioRow>
            ))
          : themeOptions().map(({ value, label, icon: Icon }) => (
              <RadioRow key={value} selected={value === theme} label={label} onPress={() => setTheme(value)}>
                <View style={styles.theme}>
                  <Text variant="bodyMedium" style={styles.flex}>
                    {label}
                  </Text>
                  <Icon size={22} color={colors.textDim} />
                </View>
              </RadioRow>
            ))}
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { alignItems: 'center', gap: spacing.xs, paddingTop: spacing.xl, paddingBottom: spacing.lg },
  list: { gap: spacing.xs },
  theme: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  footer: { flex: 1, flexDirection: 'row', gap: spacing.xs },
});
