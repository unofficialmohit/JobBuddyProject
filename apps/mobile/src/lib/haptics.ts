import { Platform, TurboModuleRegistry, type TurboModule } from 'react-native';
import type { HapticFeedbackTypes } from 'react-native-haptic-feedback';

type Kind = `${HapticFeedbackTypes}`;
type HapticsModule = TurboModule & {
  trigger(type: string, options: { enableVibrateFallback: boolean; ignoreAndroidSystemSettings: boolean }): void;
};

/** null in an older native build (JS updated over Metro); importing the library itself would crash there. */
const native = TurboModuleRegistry.get<HapticsModule>('RNHapticFeedback');

/** Android gets its own names: they go through the system, which follows the phone's touch-feedback setting. */
const play = (ios: Kind, android: Kind) => () =>
  native?.trigger(Platform.OS === 'ios' ? ios : android, {
    enableVibrateFallback: false,
    ignoreAndroidSystemSettings: false,
  });

/**
 * A light tap in the hand, always together with something visible. One per action, and only where it means something:
 * never on scrolling, tab changes or things the user did not cause.
 */
export const haptics = {
  /** another choice was picked */
  selection: play('selection', 'clockTick'),
  /** a swipe reached the point where letting go does it */
  impact: play('impactLight', 'contextClick'),
  success: play('notificationSuccess', 'confirm'),
  error: play('notificationError', 'reject'),
};
