import { tx } from '@mobile/i18n';
import { num } from '@mobile/lib/format';

/** "25% of 8", or a dash when nothing has been sent. */
export const rate = (part: number, whole: number) =>
  whole ? tx('campaigns.rateOf', { pct: Math.round((part / whole) * 100), whole: num(whole) }) : '–';
