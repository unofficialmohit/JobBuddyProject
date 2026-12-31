import { Component, type ReactNode } from 'react';
import { StatusBar, StyleSheet, View } from 'react-native';
import { TriangleAlert } from '@mobile/components/ui/icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Text } from '@mobile/components/ui';
import { tx } from '@mobile/i18n';
import { radius, spacing, useTheme } from '@mobile/theme';

type State = { error: Error | null };

/** Follows the theme like every other screen, so it reads in dark mode too. */
function Fallback({ error, onReset }: { error: Error; onReset: () => void }) {
  const { colors, dark } = useTheme();
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      <View style={styles.body}>
        <View style={[styles.icon, { backgroundColor: colors.muted }]}>
          <TriangleAlert size={28} color={colors.danger} />
        </View>
        <Text variant="title" center accessibilityRole="header">
          {tx('common.somethingWrong')}
        </Text>
        <Text color="textDim" center>
          {tx('common.crashHint')}
        </Text>
        {__DEV__ ? (
          <View style={[styles.detail, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text variant="caption" color="textDim" selectable numberOfLines={6}>
              {error.message}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={styles.footer}>
        <Button label={tx('common.restart')} onPress={onReset} block />
      </View>
    </SafeAreaView>
  );
}

/** Last line of defence: a render error shows a way back instead of a blank screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return <Fallback error={this.state.error} onReset={() => this.setState({ error: null })} />;
  }
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.xl, gap: spacing.md },
  icon: { width: 64, height: 64, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  detail: {
    alignSelf: 'stretch',
    borderWidth: 1,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    padding: spacing.sm,
    marginTop: spacing.xs,
  },
  footer: { padding: spacing.md },
});
