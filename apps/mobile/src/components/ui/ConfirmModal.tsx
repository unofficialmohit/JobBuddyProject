import { useEffect, useState } from 'react';
import { Keyboard, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { create } from 'zustand';
import { Button } from '@mobile/components/ui/Button';
import { Glass, GlassGroup, PaneContent, useRealGlass } from '@mobile/components/ui/Glass';
import { Text } from '@mobile/components/ui/Text';
import { tx } from '@mobile/i18n';
import { radius, spacing } from '@mobile/theme';
import { curve, duration, onceSteady } from '@mobile/theme/motion';

type Answer = {
  label: string;
  onPress: () => void;
  /** it takes something away: red words */
  danger?: boolean;
};
type Question = {
  title: string;
  /** what happens then */
  body: string;
  /** the words for leaving everything as it is; "Cancel" when left out */
  keep?: string;
  /** what can be done; with more than one, the main one last */
  answers: [Answer, ...Answer[]];
};

const useQuestion = create<{ open: boolean; question: Question | null }>(() => ({ open: false, question: null }));
const close = () => useQuestion.setState({ open: false });

/**
 * Asks before something that cannot be taken back, in the app's own popup (never `Alert`). Can be called from anywhere
 * on a screen; not from a `ContactSheet`, because the iPhone opens no second window over one.
 */
export function askFirst(question: Question) {
  Keyboard.dismiss(); // it would cover the lower half of the popup
  useQuestion.setState({ open: true, question });
}

const answer = (act: () => void) => () => {
  if (!useQuestion.getState().open) return; // a second tap while the popup is leaving must not do it twice
  close();
  act();
};

// a fade is fine with reduced motion, so it always runs; only the growing is left out then
const fade = { easing: curve.out, reduceMotion: ReduceMotion.Never };

/**
 * Shows what `askFirst` asks, in the middle of the darkened page. There is one for the whole app (App.tsx). A tap beside
 * it or the back button is a no.
 */
export function ConfirmModal() {
  const { open, question } = useQuestion();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const real = useRealGlass();
  const [mounted, setMounted] = useState(open); // stays true until it is out of sight
  if (open && !mounted) setMounted(true);
  const [drawn, setDrawn] = useState(false); // its window is there
  const wanted = useSharedValue(false);
  const shown = useSharedValue(0); // 0 hidden, 1 open

  useEffect(() => {
    if (!mounted) return;
    const gone = () => {
      if (useQuestion.getState().open) return; // asked again at the last moment
      setMounted(false);
      setDrawn(false);
    };
    wanted.set(open);
    if (!open)
      shown.set(
        withTiming(0, { ...fade, duration: duration.press }, finished => {
          if (finished) scheduleOnRN(gone);
        }),
      );
    else if (drawn)
      scheduleOnUI(() => {
        onceSteady(() => {
          if (wanted.get()) shown.set(withTiming(1, { ...fade, duration: duration.small }));
        });
      });
  }, [open, drawn, mounted, shown, wanted]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: shown.get() }));
  const cardStyle = useAnimatedStyle(() => {
    const to = shown.get();
    const scale = reduce ? 1 : 0.95 + 0.05 * to;
    // real glass is not drawn while it is see-through: it is there at once and only grows
    if (real) return { transform: [{ scale: to === 0 ? 0.01 : scale }] };
    return { opacity: to, transform: [{ scale }] };
  });

  const last = question ? question.answers.length - 1 : 0;
  const [group, button] = last ? [styles.stacked] : [styles.row, styles.wide];
  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      onRequestClose={close}
      onShow={() => setDrawn(true)}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]} />
      {/* not for screen readers: they have the button that says no */}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={close}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      />
      <View
        pointerEvents="box-none"
        style={[styles.page, { paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.xl }]}
      >
        {question ? (
          <Animated.View accessibilityViewIsModal onAccessibilityEscape={close} style={[styles.card, cardStyle]}>
            <Glass kind="pane" style={[StyleSheet.absoluteFill, styles.pane]} />
            <PaneContent>
              {/* scrolls only when large letters make the words taller than the screen; the buttons stay in view */}
              <ScrollView bounces={false} style={styles.words} contentContainerStyle={styles.text}>
                <Text variant="heading" accessibilityRole="header">
                  {question.title}
                </Text>
                <Text color="textDim">{question.body}</Text>
              </ScrollView>
              <GlassGroup style={[styles.buttons, group]}>
                <Button
                  wrap
                  variant="outline"
                  label={question.keep ?? tx('common.cancel')}
                  onPress={close}
                  style={button}
                />
                {question.answers.map(({ label, danger, onPress }, i) => (
                  <Button
                    key={label}
                    wrap
                    variant={danger ? 'danger' : i === last ? 'primary' : 'outline'}
                    label={label}
                    onPress={answer(onPress)}
                    style={button}
                  />
                ))}
              </GlassGroup>
            </PaneContent>
          </Animated.View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: '#00000066' },
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md },
  card: { width: '100%', maxWidth: 400, maxHeight: '100%' },
  pane: { borderRadius: radius.xl },
  words: { flexGrow: 0, flexShrink: 1 },
  text: { gap: spacing.xs, paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
  buttons: { gap: spacing.sm, padding: spacing.lg },
  // side by side; words too long for that go one above the other, with leaving it at the bottom
  row: { flexDirection: 'row', flexWrap: 'wrap-reverse' },
  stacked: { flexDirection: 'column-reverse' },
  // two short ones are equally wide; the share is of the whole popup, so half of it would not fit twice
  wide: { flexGrow: 1, minWidth: '40%' },
});
