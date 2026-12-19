import '@mobile/i18n';
import { QueryClientProvider } from '@tanstack/react-query';
import { StatusBar, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Toaster } from 'sonner-native';
import { queryClient } from '@mobile/api/queryClient';
import { ErrorBoundary } from '@mobile/app/ErrorBoundary';
import { RootNavigator } from '@mobile/navigation/RootNavigator';
import { fonts, useTheme } from '@mobile/theme';

export default function App() {
  const { colors, dark } = useTheme();
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <KeyboardProvider>
          <QueryClientProvider client={queryClient}>
            <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
            <ErrorBoundary>
              <RootNavigator />
            </ErrorBoundary>
            <Toaster
              position="top-center"
              theme={dark ? 'dark' : 'light'}
              toastOptions={{
                titleStyle: { fontFamily: fonts.medium },
                style: { backgroundColor: colors.card, borderColor: colors.border },
              }}
            />
          </QueryClientProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
