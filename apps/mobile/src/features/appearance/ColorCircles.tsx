import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { Text, Touchable } from '@mobile/components/ui';
import { Check, Smartphone } from '@mobile/components/ui/icons';
import { tx } from '@mobile/i18n';
import { haptics } from '@mobile/lib/haptics';
import { radius, TOUCH, useTheme } from '@mobile/theme';
import { colorChoices, lookOf, type ColorChoice } from '@mobile/theme/look';

const PER_ROW = 6;

type Picking = { value: ColorChoice; onChange: (color: ColorChoice) => void };

/** The app's colours to pick from, each as buttons have it in the theme on screen. */
export function ColorCircles(picking: Picking) {
  return (
    <View style={styles.grid} accessibilityRole="radiogroup">
      {colorChoices.map(color => (
        <Option key={color} color={color} style={styles.cell} {...picking}>
          <Circle color={color} picked={color === picking.value} />
        </Option>
      ))}
    </View>
  );
}

/** The phone's own colour, which can be any: in a row of its own, with words, its circle under those of the grid. */
export function PhoneColor(picking: Picking) {
  return (
    <Option color="phone" style={styles.row} {...picking}>
      <View style={styles.cell}>
        <Circle color="phone" picked={picking.value === 'phone'} />
      </View>
      <View style={styles.words}>
        <Text>{tx('themeScreen.colors.phone')}</Text>
        <Text variant="caption" color="textDim">
          {tx('themeScreen.phoneHint')}
        </Text>
      </View>
    </Option>
  );
}

function Option({
  color,
  value,
  onChange,
  style,
  children,
}: Picking & { color: ColorChoice; style: ViewStyle; children: ReactNode }) {
  const picked = color === value;
  return (
    <Touchable
      accessibilityRole="radio"
      accessibilityState={{ checked: picked }}
      accessibilityLabel={tx(`themeScreen.colors.${color}`)}
      onPress={() => {
        if (picked) return;
        haptics.selection();
        onChange(color);
      }}
      sink={color === 'phone' ? 1 : 0.92}
      style={style}
    >
      {children}
    </Touchable>
  );
}

function Circle({ color, picked }: { color: ColorChoice; picked: boolean }) {
  const { dark } = useTheme();
  const { primary, fill, onFill } = lookOf(color)[dark ? 'dark' : 'light'];
  const Mark = picked ? Check : color === 'phone' ? Smartphone : null;
  return (
    <View style={[styles.ring, picked && { borderColor: primary }]}>
      <View style={[styles.circle, { backgroundColor: fill }]}>
        {Mark ? <Mark size={18} strokeWidth={picked ? 3 : 2} color={onFill} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / PER_ROW}%`, minHeight: TOUCH + 4, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  words: { flex: 1, gap: 2 },
  ring: { borderWidth: 2, borderColor: 'transparent', borderRadius: radius.pill, padding: 3 },
  circle: { width: 34, height: 34, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
