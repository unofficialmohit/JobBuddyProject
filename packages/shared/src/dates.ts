/** True when the timestamp carries a time of day. Many job sources give only a date, stored as midnight UTC. */
export const hasTimeOfDay = (iso: string): boolean => {
  const d = new Date(iso);
  return d.getUTCHours() !== 0 || d.getUTCMinutes() !== 0 || d.getUTCSeconds() !== 0 || d.getUTCMilliseconds() !== 0;
};

/**
 * A posting time for people: "19 Dec 2026, 3:45 PM" in the reader's locale and timezone, or only the date
 * ("19 Dec 2026") when the source gave no time. A date-only value is shown in UTC so that the day cannot shift.
 * Empty for a missing or invalid value. `timeZone` defaults to the device's.
 */
export function formatPostedAt(iso: string | null | undefined, locale: string, timeZone?: string): string {
  if (!iso || Number.isNaN(new Date(iso).getTime())) return '';
  const date = { day: 'numeric', month: 'short', year: 'numeric' } as const;
  const timed = hasTimeOfDay(iso);
  const options: Intl.DateTimeFormatOptions = timed
    ? { ...date, hour: 'numeric', minute: '2-digit', ...(timeZone ? { timeZone } : {}) }
    : { ...date, timeZone: 'UTC' };
  try {
    return new Intl.DateTimeFormat(locale, options).format(new Date(iso));
  } catch {
    return new Intl.DateTimeFormat('en', options).format(new Date(iso));
  }
}
