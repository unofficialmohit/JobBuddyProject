import '@mobile/i18n';
import { QueryClientProvider } from '@tanstack/react-query';
import { StatusBar, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Toaster } from 'sonner-native';
import { queryClient } from '@mobile/api/queryClient';
import { BackendGate } from '@mobile/app/BackendGate';
import { SendingNotice } from '@mobile/backend/SendingNotice';
import { ErrorBoundary } from '@mobile/app/ErrorBoundary';
import { IntroScreens } from '@mobile/features/appearance/IntroScreens';
import { RootNavigator } from '@mobile/navigation/RootNavigator';
import { usePreferences } from '@mobile/store/preferences';
import { fonts, radius, useTheme } from '@mobile/theme';

export default function App() {
  const { colors, dark } = useTheme();
  // Screens read their words when they render, so a new language redraws the whole tree.
  const language = usePreferences(s => s.language);
  const introDone = usePreferences(s => s.introDone);
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <KeyboardProvider>
          <QueryClientProvider client={queryClient}>
            <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
            <ErrorBoundary>
              <BackendGate>
                {introDone ? (
                  <ErrorBoundary key={language ?? 'device'}>
                    <RootNavigator />
                    <SendingNotice />
                  </ErrorBoundary>
                ) : (
                  <IntroScreens />
                )}
              </BackendGate>
            </ErrorBoundary>
            <Toaster
              position="top-center"
              theme={dark ? 'dark' : 'light'}
              toastOptions={{
                titleStyle: { fontFamily: fonts.medium },
                descriptionStyle: { fontFamily: fonts.regular, color: colors.textDim },
                style: {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  borderRadius: radius.lg,
                  borderCurve: 'continuous',
                },
                actionButtonStyle: { backgroundColor: colors.secondary, borderWidth: 0, borderRadius: radius.pill },
                actionButtonTextStyle: { fontFamily: fonts.medium, color: colors.text },
              }}
            />
          </QueryClientProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
