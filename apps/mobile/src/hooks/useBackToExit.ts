import { useCallback, useRef } from 'react';
import { BackHandler, Platform, ToastAndroid } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { tx } from '@mobile/i18n';

const WINDOW_MS = 2000;

/**
 * On a root screen (the jobs list, sign-in), Android back asks for a second press within 2 s before leaving the
 * app, so a stray back doesn't close it. Only active while the screen is focused.
 */
export function useBackToExit() {
  const lastPress = useRef(0);
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        const now = Date.now();
        if (now - lastPress.current < WINDOW_MS) return false; // let Android close the app
        lastPress.current = now;
        ToastAndroid.show(tx('exitApp.tapAgain'), ToastAndroid.SHORT);
        return true;
      });
      return () => sub.remove();
    }, []),
  );
}
