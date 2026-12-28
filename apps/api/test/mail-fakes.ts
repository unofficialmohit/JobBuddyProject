import type { CoreDeps } from '@jobbuddy/core';

type Mailer = NonNullable<CoreDeps['mailer']>;
type Inbox = NonNullable<CoreDeps['inbox']>;
type Sent = Parameters<Mailer['send']>[1];
type InboxMail = Awaited<ReturnType<Inbox['scan']>>['messages'][number];

/** A received mail with these fields; the rest is what a plain mail written by a person has. */
export const inboxMail = (m: Partial<InboxMail> & Pick<InboxMail, 'uid' | 'from' | 'subject' | 'text'>): InboxMail => ({
  inReplyTo: null,
  references: [],
  headers: {},
  name: null,
  replyTo: null,
  messageId: `<in-${m.uid}@mail.test>`,
  attachments: [],
  at: new Date('2026-12-21T09:00:00Z'),
  ...m,
});

/** Stand-ins for the mail server: records what is sent, fails when told to, and has an inbox the test fills. */
export function mailFakes() {
  const sent: Sent[] = [];
  const failNext: unknown[] = [];
  const scans: unknown[] = [];
  /** everything that ever arrived, for a search by sender */
  const mailbox: InboxMail[] = [];
  const searches: string[][] = [];
  let incoming: InboxMail[] = [];

  const mailer: Mailer = {
    send(_creds, mail) {
      const err = failNext.shift();
      if (err) return Promise.reject(err as Error);
      sent.push(mail);
      return Promise.resolve();
    },
  };
  const inbox: Inbox = {
    scan(_creds, state, _since, wanted) {
      scans.push(state);
      const messages = incoming.filter(m => wanted(m).want);
      incoming = [];
      return Promise.resolve({ messages, state: { uidValidity: '7', lastUid: 100 + scans.length } });
    },
    from(_creds, addresses) {
      searches.push(addresses);
      return Promise.resolve(mailbox.filter(m => m.from && addresses.includes(m.from)));
    },
  };
  return {
    mailer,
    inbox,
    sent,
    failNext,
    scans,
    mailbox,
    searches,
    /** new mail for the next inbox check */
    receive: (mails: InboxMail[]) => {
      incoming = mails;
      mailbox.push(...mails);
    },
  };
}
