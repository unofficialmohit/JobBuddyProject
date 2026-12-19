import type { SendingRules } from '@shared/settings';

/*
 * The sending window in the user's time zone. Shared so the API sends inside it and the apps can say when that is.
 * The phone's Node has no ICU (Intl is missing), so zones fall back to a fixed-offset table, then the device clock.
 */

/** Standard offsets in minutes for common zones without daylight saving (fallback when Intl is missing). */
const FIXED_OFFSETS: Record<string, number> = {
  UTC: 0,
  'Etc/UTC': 0,
  'Asia/Kolkata': 330,
  'Asia/Calcutta': 330,
  'Asia/Kathmandu': 345,
  'Asia/Dhaka': 360,
  'Asia/Karachi': 300,
  'Asia/Dubai': 240,
  'Asia/Riyadh': 180,
  'Asia/Singapore': 480,
  'Asia/Kuala_Lumpur': 480,
  'Asia/Shanghai': 480,
  'Asia/Hong_Kong': 480,
  'Asia/Manila': 480,
  'Asia/Jakarta': 420,
  'Asia/Bangkok': 420,
  'Asia/Tokyo': 540,
  'Asia/Seoul': 540,
  'Africa/Lagos': 60,
  'Africa/Nairobi': 180,
};

/** Minutes the zone is ahead of UTC at `at`. */
export function zoneOffsetMinutes(timeZone: string, at: Date): number {
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function') {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
      }).formatToParts(at);
      const get = (type: string) => Number(parts.find(p => p.type === type)?.value);
      const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
      if (Number.isFinite(asUtc)) return Math.round((asUtc - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
    }
  } catch {
    // unknown zone or no ICU: fall through
  }
  return FIXED_OFFSETS[timeZone] ?? -at.getTimezoneOffset();
}

/** Local weekday (0 = Sunday), minutes since local midnight, and the UTC instant of local midnight. */
export function localTime(at: Date, timeZone: string) {
  const offset = zoneOffsetMinutes(timeZone, at);
  const local = new Date(at.getTime() + offset * 60_000);
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  const midnightUtc = new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - offset * 60_000,
  );
  return { weekday: local.getUTCDay(), minutes, midnightUtc };
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

export function inSendingWindow(rules: SendingRules, at: Date): boolean {
  const { weekday, minutes } = localTime(at, rules.timezone);
  return (
    rules.weekdays.includes(weekday) && minutes >= toMinutes(rules.windowStart) && minutes < toMinutes(rules.windowEnd)
  );
}

/** The first moment at or after `from` inside the sending window; null when the rules allow no time at all. */
export function nextSendingTime(rules: SendingRules, from: Date): Date | null {
  if (inSendingWindow(rules, from)) return from;
  const start = toMinutes(rules.windowStart);
  if (start >= toMinutes(rules.windowEnd)) return null;
  for (let day = 0; day <= 7; day++) {
    const { weekday, midnightUtc } = localTime(new Date(from.getTime() + day * 86_400_000), rules.timezone);
    const opens = new Date(midnightUtc.getTime() + start * 60_000);
    if (rules.weekdays.includes(weekday) && opens > from) return opens;
  }
  return null;
}
