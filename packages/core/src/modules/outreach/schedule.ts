import type { SendingRules } from '@jobbuddy/shared';

/*
 * Sending window, daily cap day and the gap between sends, in the user's time zone.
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

/**
 * The pause after a send, between the minimum and maximum delay. Derived from the sent email's id, so every
 * runner computes the same pause without storing it, and the pauses still vary from send to send.
 */
export function gapAfter(emailId: string, rules: SendingRules): number {
  let h = 2166136261;
  for (let i = 0; i < emailId.length; i++) h = Math.imul(h ^ emailId.charCodeAt(i), 16777619);
  const span = rules.maxDelayMinutes - rules.minDelayMinutes + 1;
  return (rules.minDelayMinutes + ((h >>> 0) % span)) * 60_000;
}

/** When follow-up `step` (1-based) goes out after the step before it was sent. Null when the rules have no gap for it. */
export function followUpAt(sentAt: Date, step: number, rules: SendingRules): Date | null {
  const days = rules.followUps[step - 1];
  return days ? new Date(sentAt.getTime() + days * 86_400_000) : null;
}
