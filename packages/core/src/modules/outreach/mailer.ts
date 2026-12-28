import nodemailer from 'nodemailer';
import type { SmtpCredentials } from '@core/modules/settings/service';

export type OutgoingMail = {
  to: string;
  subject: string;
  /** plain text, opt-out line included */
  text: string;
  /** full header value, with angle brackets */
  messageId: string;
  inReplyTo?: string;
  references?: string[];
  attachment?: { fileName: string; contentType: string; content: Buffer };
};

/** Sends one email. The real one speaks SMTP; tests pass a fake. */
export type Mailer = { send(creds: SmtpCredentials, mail: OutgoingMail): Promise<void> };

export function createSmtpMailer(): Mailer {
  return {
    async send(creds, mail) {
      const transport = nodemailer.createTransport({
        host: creds.host,
        port: creds.port,
        secure: creds.secure,
        auth: { user: creds.user, pass: creds.password },
        connectionTimeout: 20_000,
        greetingTimeout: 20_000,
        socketTimeout: 60_000,
      });
      try {
        await transport.sendMail({
          from: { name: creds.fromName, address: creds.user },
          ...(creds.replyTo ? { replyTo: creds.replyTo } : {}),
          to: mail.to,
          subject: mail.subject,
          text: mail.text,
          messageId: mail.messageId,
          ...(mail.inReplyTo ? { inReplyTo: mail.inReplyTo, references: mail.references ?? [mail.inReplyTo] } : {}),
          ...(mail.attachment
            ? {
                attachments: [
                  {
                    filename: mail.attachment.fileName,
                    contentType: mail.attachment.contentType,
                    content: mail.attachment.content,
                  },
                ],
              }
            : {}),
        });
      } finally {
        transport.close();
      }
    },
  };
}

/** Our Message-ID for an email: unique, and on the sender's own domain so it does not look forged. */
export const messageIdFor = (emailId: string, fromAddress: string) =>
  `<${emailId}@${fromAddress.split('@')[1] ?? 'jobbuddy.local'}>`;

export type SendFailure = 'retry' | 'failed' | 'bounced';

/**
 * What to do after a failed send:
 * - retry: temporary (4xx reply, network trouble, login trouble that a later try may not have)
 * - bounced: the server said the mailbox does not exist, so the address is suppressed
 * - failed: any other permanent (5xx) answer, or an address nodemailer refuses before it contacts the server
 */
export function classifySendError(err: unknown): SendFailure {
  const e = err as { responseCode?: number; code?: string; command?: string; response?: string; message?: string };
  const code = typeof e?.responseCode === 'number' ? e.responseCode : null;
  const text = `${e?.response ?? ''} ${e?.message ?? ''}`;
  if (code !== null && code >= 500) {
    if (code === 535 || code === 534 || code === 530) return 'retry'; // auth: the user may fix the App Password
    return /\b5\.1\.[01]\b|user unknown|no such user|does not exist/i.test(text) ? 'bounced' : 'failed';
  }
  if (code === null && e?.code === 'EENVELOPE' && e.command === 'API') return 'failed';
  return 'retry';
}

export const errorText = (err: unknown) => {
  const e = err as { response?: string; message?: string };
  return String(e?.response ?? e?.message ?? err).slice(0, 300);
};
