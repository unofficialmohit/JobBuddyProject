import { z } from 'zod';
import type { EmailDetail } from '@shared/outreach';

/* Every email sent and received about one job. */

/** A mail next to the sent emails of a thread: a reply that came in, or the user's answer to one. */
export type MailMessage = {
  id: string;
  /** the sent email it belongs to */
  emailId: string;
  threadId: string;
  /** in: received; out: written by the user */
  direction: 'in' | 'out';
  /** who wrote it (in) or who it went to (out) */
  address: string;
  name: string | null;
  subject: string;
  body: string;
  /** an automatic answer such as an out-of-office note: it does not count as a reply */
  auto: boolean;
  /** file names; the files of a received mail stay in the mailbox */
  attachments: string[];
  at: string;
};

/** One recipient's emails: the first email with its follow-ups, and what came back. */
export type ConversationThread = {
  id: string;
  /** in step order; drafts are left out */
  emails: EmailDetail[];
  /** oldest first */
  messages: MailMessage[];
};

export type Conversation = {
  /** null when the job no longer exists: then there is only the one thread */
  job: { id: string; title: string } | null;
  companyId: string;
  company: string;
  /** the one with the latest mail first */
  threads: ConversationThread[];
};

/** Answer in a thread: to one of its received mails, else to the latest one. */
export const replySchema = z.object({
  body: z.string().trim().min(1).max(10_000),
  /** the received mail to answer */
  messageId: z.uuid().optional(),
  /** a resume to attach */
  resumeId: z.uuid().nullable().default(null),
});
export type ReplyInput = z.input<typeof replySchema>;

/** "Re: …" once, however often a thread goes back and forth. */
export const replySubject = (subject: string) => (/^\s*re\s*:/i.test(subject) ? subject.trim() : `Re: ${subject}`);

const isQuote = (line: string) => /^\s*>/.test(line);

/** Lines mail programs put above the email they quote, when they do not mark every quoted line with ">". */
const SEPARATOR =
  /^\s*(-{2,}\s*(original message|forwarded message|ursprüngliche nachricht|message d'origine|mensaje original|mensagem original)|_{10,}\s*$|on .+ wrote:\s*$)/i;

/** "On Mon, 21 Dec 2026 at 10:31, Asha Rao <asha@mail.com>" is often wrapped before its "wrote:". */
const isWrappedOn = (lines: string[], i: number) =>
  /^\s*on .+/i.test(lines[i]!) && /^\s*(<\S+>\s*)?wrote:\s*$/i.test(lines[i + 1] ?? '');

/** Outlook's block: "From: …" with "Sent:" or "To:" right under it. */
const isHeaderBlock = (lines: string[], i: number) =>
  /^\s*\*?from:\*?\s.+/i.test(lines[i]!) &&
  lines.slice(i + 1, i + 4).some(l => /^\s*\*?(sent|date|to|subject):/i.test(l));

/** Where the line introducing a quote ("Le lundi, Asha a écrit :") starts, given the first quoted line. */
function introStart(lines: string[], quote: number): number {
  let last = quote - 1;
  while (last >= 0 && !lines[last]!.trim()) last--;
  // in any language it ends in a colon, and names an address or a time
  const line = lines[last] ?? '';
  if (!/[:：]\s*$/.test(line)) return quote;
  // wrapped in the middle of the address: "…, Asha Rao <" / "asha@mail.com>:"
  if (line.includes('>') && !line.includes('<') && lines[last - 1]?.includes('<')) return last - 1;
  return /[@\d]/.test(line) ? last : quote;
}

/**
 * Splits a reply into what was written and the older email quoted under it. Nothing the sender wrote is ever put in
 * `quoted`: answers written between or below the quoted lines keep the whole mail as `text`.
 */
export function splitReply(body: string): { text: string; quoted: string } {
  const lines = body.replace(/\r\n?/g, '\n').split('\n');
  const whole = { text: lines.join('\n').trim(), quoted: '' };
  const start = lines.findIndex(
    (l, i) => isQuote(l) || SEPARATOR.test(l) || isWrappedOn(lines, i) || (i > 0 && isHeaderBlock(lines, i)),
  );
  if (start < 0) return whole;
  const firstMarked = lines.findIndex((l, i) => i >= start && isQuote(l));
  if (firstMarked >= 0 && lines.slice(firstMarked).some(l => l.trim() && !isQuote(l))) return whole;
  const cut = isQuote(lines[start]!) ? introStart(lines, start) : start;
  const text = lines.slice(0, cut).join('\n').trim();
  return text ? { text, quoted: lines.slice(cut).join('\n').trim() } : whole;
}

/** Text cut at its web addresses, so a screen can make those links. */
export function linkParts(text: string): { text: string; url: boolean }[] {
  // punctuation after an address belongs to the sentence, and so does a bracket it did not open
  return text
    .split(/(https?:\/\/(?:[^\s<>"()]|\([^\s<>"()]*\))*(?:[^\s<>"'.,;:!?()\]]|\([^\s<>"()]*\)))/)
    .map((part, i) => ({ text: part, url: i % 2 === 1 }))
    .filter(p => p.text);
}
