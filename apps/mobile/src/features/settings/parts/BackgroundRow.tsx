import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { BatteryCharging } from '@mobile/components/ui/icons';
import { batteryOptimization } from '@mobile/backend/background';
import { apiMode } from '@mobile/backend/mode';
import { NavRow } from '@mobile/features/settings/parts/NavRow';
import { tx } from '@mobile/i18n';

/**
 * Only in builds that run the API on the phone: Android's battery saver can pause the app and with it the sending,
 * so this asks for the exemption. The state is read again when the user comes back from the system dialog.
 */
export function BackgroundRow() {
  const [exempt, setExempt] = useState<boolean | null>(null);
  const check = useCallback(() => {
    void batteryOptimization.isExempt().then(setExempt);
  }, []);

  useEffect(() => {
    check();
    const sub = AppState.addEventListener('change', s => s === 'active' && check());
    return () => sub.remove();
  }, [check]);

  if (apiMode !== 'local' || !batteryOptimization.available) return null;
  return (
    <NavRow
      icon={BatteryCharging}
      opens={false} // a question of the phone's, not a screen
      title={tx('settingsScreen.backgroundRow')}
      state={
        exempt === null // not read yet
          ? undefined
          : exempt
            ? { text: tx('settingsScreen.allowed'), spoken: tx('settingsScreen.backgroundOn') }
            : {
                text: tx('settingsScreen.notAllowed'),
                spoken: tx('settingsScreen.backgroundOff'),
                color: 'fitReview',
              }
      }
      onPress={() => void batteryOptimization.askExemption()}
    />
  );
}
