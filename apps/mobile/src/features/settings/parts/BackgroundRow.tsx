import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { BatteryCharging } from 'lucide-react-native';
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
      title={tx('settingsScreen.backgroundRow')}
      hint={exempt ? tx('settingsScreen.backgroundOn') : tx('settingsScreen.backgroundOff')}
      onPress={() => void batteryOptimization.askExemption()}
    />
  );
}
