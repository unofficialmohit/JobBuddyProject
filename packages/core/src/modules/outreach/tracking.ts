import { splitReply } from '@jobbuddy/shared';
import { htmlToText } from '@core/modules/jobs/text';

/*
 * Reading the inbox: which incoming mail is a reply to one of our emails, a bounce notice, an opt-out or an
 * auto-reply. Pure functions over headers and text, so they are tested without a mail server.
 */

export type InboxHeader = {
  uid: number;
  /** lowercased sender address */
  from: string | null;
  subject: string;
  inReplyTo: string | null;
  /** message ids from In-Reply-To and References */
  references: string[];
  /** lowercased header name → value, for the few headers we read */
  headers: Record<string, string>;
};

/** A sent email the inbox check can match against. */
export type SentRef = { id: string; threadId: string; toEmail: string; messageId: string };

export type SentIndex = { byMessageId: Map<string, SentRef>; byAddress: Map<string, SentRef> };

/** The mail itself is one we sent: a copy of it lands in the inbox when it went to the user's own address. */
export const isOurs = (messageId: string | null, index: SentIndex) =>
  !!messageId && index.byMessageId.has(normalizeId(messageId));

/** Builds lookups; for an address emailed more than once, the latest email wins (refs come oldest first). */
export function indexSent(refs: SentRef[]): SentIndex {
  const byMessageId = new Map<string, SentRef>();
  const byAddress = new Map<string, SentRef>();
  for (const r of refs) {
    byMessageId.set(normalizeId(r.messageId), r);
    byAddress.set(r.toEmail, r);
  }
  return { byMessageId, byAddress };
}

const normalizeId = (id: string) => id.trim().replace(/^<|>$/g, '').toLowerCase();

/** Every <id@host> in a text (header values, or the raw source of a bounce). */
export function messageIdsIn(text: string): string[] {
  return [...text.matchAll(/<([^<>\s@]+@[^<>\s]+)>/g)].map(m => m[1]!.toLowerCase());
}

/** Parses a raw header block (folded lines joined). Keeps the first value of each name. */
export function parseHeaderBlock(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  const unfolded = raw.replace(/\r?\n[ \t]+/g, ' ');
  for (const line of unfolded.split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i <= 0) continue;
    const name = line.slice(0, i).trim().toLowerCase();
    if (!(name in out)) out[name] = line.slice(i + 1).trim();
  }
  return out;
}

/** Out-of-office and other automatic answers: they do not count as a reply and do not stop follow-ups. */
export function isAutoReply(h: InboxHeader): boolean {
  const auto = h.headers['auto-submitted']?.toLowerCase();
  if (auto && auto !== 'no') return !isBounce(h);
  if (h.headers['x-autoreply'] || h.headers['x-autorespond']) return true;
  if (/^(auto_reply|bulk|junk)$/i.test(h.headers.precedence ?? '')) return true;
  return /^(automatic reply|auto(matic)?[- ]?reply|out of (the )?office|ooo\b|autoreply)/i.test(h.subject.trim());
}

/** Delivery failure notices from mail servers. */
export function isBounce(h: InboxHeader): boolean {
  const type = h.headers['content-type']?.toLowerCase() ?? '';
  if (type.includes('multipart/report') && type.includes('delivery-status')) return true;
  if (/^(mailer-daemon|postmaster)@/i.test(h.from ?? '')) return true;
  return /^(undeliver|delivery status notification \(failure\)|mail delivery (failed|subsystem)|returned mail|failure notice)/i.test(
    h.subject.trim(),
  );
}

/** Should the reader download this message's text? */
export function isRelevant(h: InboxHeader, index: SentIndex): boolean {
  if (isBounce(h)) return true;
  if (h.references.some(id => index.byMessageId.has(id))) return true;
  return !!h.from && index.byAddress.has(h.from);
}

const byThread = (h: InboxHeader, index: SentIndex): SentRef | null => {
  for (const id of h.references) {
    const hit = index.byMessageId.get(id);
    if (hit) return hit;
  }
  return null;
};

/** The sent email this message replies to: by its thread headers first, then by the sender's address. */
export function matchReply(h: InboxHeader, index: SentIndex): SentRef | null {
  if (isBounce(h) || isAutoReply(h)) return null;
  return byThread(h, index) ?? (h.from ? (index.byAddress.get(h.from) ?? null) : null);
}

/** The sent email an automatic answer is about. By its thread headers only: a newsletter comes from an address too. */
export const matchAutoReply = (h: InboxHeader, index: SentIndex): SentRef | null =>
  !isBounce(h) && isAutoReply(h) ? byThread(h, index) : null;

/**
 * The sent email a bounce notice is about. Only permanent failures count: a "delayed" notice (status 4.x.x)
 * means the server is still trying.
 */
export function matchBounce(h: InboxHeader, rawSource: string, index: SentIndex): SentRef | null {
  if (!isBounce(h)) return null;
  const action = /^\s*action:\s*(\w+)/im.exec(rawSource)?.[1]?.toLowerCase();
  const status = /^\s*status:\s*(\d)\.\d+\.\d+/im.exec(rawSource)?.[1];
  if (action === 'delayed' || action === 'delivered' || action === 'relayed' || status === '4' || status === '2') {
    return null;
  }
  for (const id of messageIdsIn(rawSource)) {
    const hit = index.byMessageId.get(id);
    if (hit) return hit;
  }
  const recipient = /^\s*(?:final|original)-recipient:\s*rfc822;\s*<?([^\s>]+@[^\s>]+)>?/im
    .exec(rawSource)?.[1]
    ?.toLowerCase();
  return recipient ? (index.byAddress.get(recipient) ?? null) : null;
}

/** Tags inside a line: without them the words around stay as they were written. */
const INLINE = /<\/?(a|abbr|b|code|em|font|i|mark|small|span|strike|strong|sub|sup|u|wbr)\b[^<>]*>/gi;
const bareUrl = (url: string) => url.replace(/^https?:\/\/|\/$/gi, '');

/**
 * An HTML mail as text. A link keeps its address after its words ("Book a time (https://…)"): in plain text the
 * reader could not open it otherwise. Pictures with a link, such as a logo in a signature, have no words and go.
 */
export function mailText(html: string): string {
  // the length is limited so that broken markup cannot make this slow
  const withUrls = html.replace(
    /<a\s[^<>]*?href\s*=\s*["']?(https?:[^"'\s<>]+)[^<>]*>([\s\S]{0,2000}?)<\/a>/gi,
    (_link, url: string, inner: string) => {
      const words = htmlToText(inner.replace(INLINE, ''));
      return !words || bareUrl(words) === bareUrl(htmlToText(url)) ? inner : `${inner} (${url})`;
    },
  );
  return htmlToText(withUrls.replace(INLINE, ''));
}

/** Why a mail server refused a message, from its raw notice: "550 5.1.1 user unknown". */
export function bounceReason(rawSource: string): string | null {
  const m = /^diagnostic-code:\s*(?:[\w-]+;\s*)?(.+(?:\r?\n[ \t]+.+)*)/im.exec(rawSource);
  return m ? m[1]!.replace(/\s+/g, ' ').trim().slice(0, 500) : null;
}

/**
 * An opt-out: the reply's first line is just "no" / "stop" / "unsubscribe" (or "no thanks"), or starts with
 * "not interested", "remove me", "please remove", "stop emailing", "don't email". "No problem, let's talk" is not one.
 */
export function isOptOut(text: string): boolean {
  const first = (
    splitReply(text)
      .text.split('\n')
      .find(l => l.trim()) ?? ''
  ).trim();
  if (/^(no|nope|stop|unsubscribe|remove)(,?\s*(thanks|thank you))?[\s.!]*$/i.test(first)) return true;
  return /^(not interested|remove me|please remove|unsubscribe|stop emailing|do not email|don'?t email)\b/i.test(first);
}
