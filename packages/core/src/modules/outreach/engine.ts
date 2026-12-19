import type { Db } from '@jobbuddy/db';
import { inSendingWindow, localTime } from '@jobbuddy/shared';
import type { InboxReader } from '@core/modules/outreach/inbox';
import {
  classifySendError,
  errorText,
  messageIdFor,
  type Mailer,
  type OutgoingMail,
} from '@core/modules/outreach/mailer';
import { createOutreachRepository } from '@core/modules/outreach/repository';
import { dailyCap, followUpAt, gapAfter } from '@core/modules/outreach/schedule';
import { indexSent, isBounce, isOptOut, isRelevant, matchBounce, matchReply } from '@core/modules/outreach/tracking';
import type { ResumeService } from '@core/modules/profile/resume';
import type { createSettingsService } from '@core/modules/settings/service';

type Deps = {
  settings: Pick<
    ReturnType<typeof createSettingsService>,
    'getSmtpCredentials' | 'sendingRules' | 'imapState' | 'saveImapState'
  >;
  resume: Pick<ResumeService, 'file'>;
  mailer: Mailer;
  inbox: InboxReader;
  now?: () => Date;
  log?: (msg: string) => void;
};

/** Temporary failures are tried this many times in all, with growing gaps. */
const MAX_ATTEMPTS = 3;
const RETRY_BASE_MS = 10 * 60_000;
/** A send still "sending" after this long died mid-way. */
const STUCK_MS = 10 * 60_000;
/** Replies and bounces are looked for on emails sent in this window. */
const TRACK_DAYS = 60;
/** The first inbox scan (no saved position) reads mail from this far back. */
const FIRST_SCAN_DAYS = 30;

export type SendOutcome = 'sent' | 'retry' | 'failed' | 'bounced' | 'skipped' | 'idle';

/**
 * The sending engine and the inbox check. Both are plain functions over the database, run by the outreach
 * scheduler on a timer and called directly by tests.
 */
export function createOutreachEngine(db: Db, deps: Deps) {
  const now = deps.now ?? (() => new Date());
  const repo = createOutreachRepository(db, now);
  const log = deps.log ?? (() => {});

  /** Sends at most one email for the user, if the window, daily cap and gap allow it. */
  async function sendNext(userId: string): Promise<SendOutcome> {
    const at = now();
    const rules = await deps.settings.sendingRules(userId);
    if (!inSendingWindow(rules, at)) return 'idle';
    const cap = dailyCap(rules, await repo.firstSent(userId), at);
    if ((await repo.sentSince(userId, localTime(at, rules.timezone).midnightUtc)) >= cap) return 'idle';
    const last = await repo.lastSent(userId);
    if (last && at.getTime() < last.sentAt.getTime() + gapAfter(last.id, rules)) return 'idle';

    const email = await repo.nextDue(userId, at);
    if (!email) return 'idle';
    const creds = await deps.settings.getSmtpCredentials(userId);
    if (!creds) return 'idle';

    const stop = async (reason: string) => {
      const ids = await repo.cancelThread(userId, email.threadId, email.step, reason);
      await repo.addEvents(userId, ids, 'cancelled', { reason });
      return 'skipped' as const;
    };
    if ((await repo.suppressed(userId, [email.toEmail])).size) {
      return stop('Address is on your do-not-email list');
    }
    const thread = await repo.threadSent(email.threadId);
    if (thread.some(s => s.status === 'replied' || s.status === 'bounced')) return stop('The thread was answered');
    const earlier = thread.filter(s => s.step < email.step);
    if (earlier.some(s => s.status !== 'sent' || !s.messageId))
      return stop('An earlier email of the thread was not sent');

    if (!(await repo.claim(email.id))) return 'skipped';
    const attempts = email.attempts + 1;

    const campaign = await repo.campaign(userId, email.campaignId);
    const resume =
      email.step === 0 && campaign?.attachResume ? await deps.resume.file(userId, campaign.resumeId) : null;
    const references = earlier.map(s => s.messageId!);
    const messageId = messageIdFor(email.id, creds.user);
    const mail: OutgoingMail = {
      to: email.toEmail,
      subject: email.subject,
      // sent exactly as written: no automated footer, so it reads like a personal email
      text: `${email.body}\n`,
      messageId,
      ...(references.length ? { inReplyTo: references[references.length - 1], references } : {}),
      ...(resume
        ? { attachment: { fileName: resume.fileName, contentType: 'application/pdf', content: resume.content } }
        : {}),
    };

    try {
      await deps.mailer.send(creds, mail);
    } catch (err) {
      const kind = classifySendError(err);
      const error = errorText(err);
      if (kind === 'retry' && attempts < MAX_ATTEMPTS) {
        const retryAt = new Date(at.getTime() + RETRY_BASE_MS * 2 ** (attempts - 1));
        await repo.setStatus(email.id, { status: 'queued', scheduledAt: retryAt, error });
        await repo.addEvent(userId, email.id, 'retry', { error, retryAt: retryAt.toISOString(), attempts });
        log(`send to ${email.toEmail} will be retried: ${error}`);
        return 'retry';
      }
      const status = kind === 'bounced' ? 'bounced' : 'failed';
      await repo.setStatus(email.id, { status, error, scheduledAt: null });
      await repo.addEvent(userId, email.id, status, { error });
      if (kind === 'bounced') await repo.suppress(userId, email.toEmail, 'bounced');
      const ids = await repo.cancelThread(userId, email.threadId, email.step + 1, `The email before it ${status}`);
      await repo.addEvents(userId, ids, 'cancelled', { reason: status });
      log(`send to ${email.toEmail} ${status}: ${error}`);
      return status;
    }

    await repo.setStatus(email.id, { status: 'sent', sentAt: at, messageId, error: null });
    await repo.addEvent(userId, email.id, 'sent', { messageId, attachment: !!resume });
    const next = followUpAt(at, email.step + 1, rules);
    if (next) await repo.scheduleStep(email.threadId, email.step + 1, next);
    else {
      const ids = await repo.cancelThread(userId, email.threadId, email.step + 1, 'No follow-up gap is set');
      await repo.addEvents(userId, ids, 'cancelled', { reason: 'no follow-up gap' });
    }
    return 'sent';
  }

  /** Reads new inbox mail: replies stop the thread's follow-ups, bounces and "no" replies suppress the address. */
  async function checkInbox(userId: string): Promise<{ replies: number; bounces: number; optOuts: number }> {
    const counts = { replies: 0, bounces: 0, optOuts: 0 };
    const at = now();
    const creds = await deps.settings.getSmtpCredentials(userId);
    if (!creds) return counts;
    const open = await repo.openSent(userId, new Date(at.getTime() - TRACK_DAYS * 86_400_000));
    if (!open.length) return counts;
    const index = indexSent(open);
    const rules = await deps.settings.sendingRules(userId);

    const scan = await deps.inbox.scan(
      creds,
      await deps.settings.imapState(userId),
      new Date(at.getTime() - FIRST_SCAN_DAYS * 86_400_000),
      h => (isBounce(h) ? { want: true, raw: true } : { want: isRelevant(h, index), raw: false }),
    );

    for (const msg of scan.messages) {
      const bounced = matchBounce(msg, msg.text, index);
      if (bounced) {
        const ids = await repo.closeThread(bounced.threadId, 'bounced');
        if (!ids.length) continue;
        await repo.addEvents(userId, ids, 'bounced', { from: msg.from, subject: msg.subject });
        await repo.suppress(userId, bounced.toEmail, 'bounced');
        const cancelled = await repo.cancelThread(userId, bounced.threadId, 0, 'The email bounced');
        await repo.addEvents(userId, cancelled, 'cancelled', { reason: 'bounced' });
        counts.bounces++;
        continue;
      }
      const replied = matchReply(msg, index);
      if (!replied) continue;
      const ids = await repo.closeThread(replied.threadId, 'replied');
      if (!ids.length) continue;
      await repo.addEvent(userId, replied.id, 'replied', { from: msg.from, subject: msg.subject });
      counts.replies++;
      if (rules.stopOnReply) {
        const cancelled = await repo.cancelThread(userId, replied.threadId, 0, 'They replied');
        await repo.addEvents(userId, cancelled, 'cancelled', { reason: 'replied' });
      }
      if (isOptOut(msg.text)) {
        await repo.suppress(userId, replied.toEmail, 'opt_out');
        const cancelled = await repo.cancelTo(userId, replied.toEmail, 'They asked not to be emailed');
        await repo.addEvents(userId, cancelled, 'cancelled', { reason: 'opt_out' });
        await repo.addEvent(userId, replied.id, 'opted_out', { from: msg.from });
        counts.optOuts++;
      }
    }
    await deps.settings.saveImapState(userId, scan.state);
    return counts;
  }

  return {
    sendNext,
    checkInbox,

    /** One pass of the sender: clears dead sends, then sends at most one email per user. */
    async sendTick(): Promise<void> {
      const at = now();
      for (const stuck of await repo.failStuck(new Date(at.getTime() - STUCK_MS))) {
        await repo.addEvent(stuck.userId, stuck.id, 'failed', { error: 'interrupted' });
      }
      for (const userId of await repo.usersWithDue(at)) {
        try {
          await sendNext(userId);
        } catch (err) {
          log(`sending failed for a user: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    },

    /** One pass of the inbox check for every user with emails waiting for an answer. */
    async inboxTick(): Promise<void> {
      const since = new Date(now().getTime() - TRACK_DAYS * 86_400_000);
      for (const userId of await repo.usersWithSentSince(since)) {
        try {
          const r = await checkInbox(userId);
          if (r.replies || r.bounces) log(`inbox: ${r.replies} replies, ${r.bounces} bounces, ${r.optOuts} opt-outs`);
        } catch (err) {
          log(`inbox check failed for a user: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    },
  };
}

export type OutreachEngine = ReturnType<typeof createOutreachEngine>;
