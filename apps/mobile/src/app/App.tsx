import '@mobile/i18n';
import { QueryClientProvider } from '@tanstack/react-query';
import { Platform, StatusBar, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';
import { Toaster } from 'sonner-native';
import { queryClient } from '@mobile/api/queryClient';
import { BackendGate } from '@mobile/app/BackendGate';
import { ConfirmModal } from '@mobile/components/ui';
import { SendingNotice } from '@mobile/backend/SendingNotice';
import { ErrorBoundary } from '@mobile/app/ErrorBoundary';
import { IntroScreens } from '@mobile/features/appearance/IntroScreens';
import { RootNavigator } from '@mobile/navigation/RootNavigator';
import { usePreferences } from '@mobile/store/preferences';
import { fonts, radius, useTheme } from '@mobile/theme';
import { drawnGlass } from '@mobile/theme/glass';

export default function App() {
  const { colors, dark } = useTheme();
  // Screens read their words when they render, so a new language redraws the whole tree.
  const language = usePreferences(s => s.language);
  const introDone = usePreferences(s => s.introDone);
  return (
    // its colour is behind every screen: without it the phone's grey window shines through while screens change
    <GestureHandlerRootView style={[styles.root, { backgroundColor: colors.background }]}>
      {/* without the first numbers it draws nothing until the phone has told them, a dark moment before the splash */}
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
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
            <ConfirmModal />
            <Toaster
              position="top-center"
              theme={dark ? 'dark' : 'light'}
              positionerStyle={styles.messages}
              toastOptions={{
                titleStyle: { fontFamily: fonts.medium },
                descriptionStyle: { fontFamily: fonts.regular, color: colors.textDim },
                style: {
                  ...drawnGlass('pane', colors, dark),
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

const styles = StyleSheet.create({
  root: { flex: 1 },
  // Android gives a touch only to views it falls inside. The box around the messages has no height of its own, so a tap
  // on "Undo" also reached the text field under it and opened the keyboard. Touches beside a message still go through.
  messages: Platform.OS === 'android' ? { bottom: 0 } : {},
});
