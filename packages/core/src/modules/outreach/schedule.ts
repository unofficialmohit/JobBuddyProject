import type { SendingRules } from '@jobbuddy/shared';

/* The gap between sends and when follow-ups fall due. The sending window itself lives in shared. */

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

/** Today's cap: the daily limit, or less while warming up (5 on the first sending day, then 3 more each day). */
export function dailyCap(rules: SendingRules, firstSentAt: Date | null, at: Date): number {
  if (!rules.warmUp || !firstSentAt) return rules.warmUp ? Math.min(rules.dailyLimit, 5) : rules.dailyLimit;
  const days = Math.floor((at.getTime() - firstSentAt.getTime()) / 86_400_000);
  return Math.min(rules.dailyLimit, 5 + 3 * Math.max(0, days));
}
