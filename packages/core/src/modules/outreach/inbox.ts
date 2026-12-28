import { ImapFlow, type FetchMessageObject, type MessageStructureObject } from 'imapflow';
import type { StoredImapState } from '@jobbuddy/db';
import { mailText, messageIdsIn, parseHeaderBlock, type InboxHeader } from '@core/modules/outreach/tracking';
import type { SmtpCredentials } from '@core/modules/settings/service';

export type InboxMessage = InboxHeader & {
  /** the sender's name, when the mail gives one */
  name: string | null;
  /** where the sender wants answers, when that is not the address it came from */
  replyTo: string | null;
  /** Message-ID header, with its angle brackets */
  messageId: string | null;
  /** file names of its attachments */
  attachments: string[];
  /** when the mail server received it */
  at: Date;
  /** the message as plain text (an HTML-only mail is turned into text), or its raw source for a bounce notice */
  text: string;
};

type InboxScan = { messages: InboxMessage[]; state: Pick<StoredImapState, 'uidValidity' | 'lastUid'> };
type Wanted = (h: InboxHeader) => { want: boolean; raw: boolean };

/** Reads inbox mail. The real one speaks IMAP; tests pass a fake. */
export type InboxReader = {
  /**
   * Messages after `state` (or since `since` when there is no usable state), keeping only those `wanted` accepts,
   * and the state to pass next time.
   */
  scan(creds: SmtpCredentials, state: StoredImapState | null, since: Date, wanted: Wanted): Promise<InboxScan>;
  /** Every mail from these addresses since a date, however far the scans have read. */
  from(creds: SmtpCredentials, addresses: string[], since: Date): Promise<InboxMessage[]>;
};

const MAX_PER_SCAN = 500;
/** Addresses per IMAP search: long OR queries are refused by some servers. */
const SEARCH_ADDRESSES = 10;
const TEXT_BYTES = 50_000;
const RAW_BYTES = 200_000;
const HEADERS = ['references', 'auto-submitted', 'content-type', 'x-autoreply', 'x-autorespond', 'precedence'];

type Details = Omit<InboxMessage, 'text'>;

function detailsOf(msg: FetchMessageObject): Details {
  const env = msg.envelope;
  const headers = parseHeaderBlock(msg.headers?.toString('utf8') ?? '');
  const inReplyTo = env?.inReplyTo ?? null;
  const references = [...new Set([...messageIdsIn(inReplyTo ?? ''), ...messageIdsIn(headers.references ?? '')])];
  const from = env?.from?.[0]?.address?.toLowerCase() ?? null;
  const replyTo = env?.replyTo?.[0]?.address?.toLowerCase() ?? null;
  const received = new Date(msg.internalDate ?? env?.date ?? Date.now());
  return {
    uid: msg.uid,
    from,
    subject: env?.subject ?? '',
    inReplyTo,
    references,
    headers,
    name: env?.from?.[0]?.name?.trim() || null,
    replyTo: replyTo && replyTo !== from ? replyTo : null,
    messageId: env?.messageId ?? null,
    attachments: attachmentNames(msg.bodyStructure),
    at: Number.isNaN(received.getTime()) ? new Date() : received,
  };
}

/** Every leaf part of a message, in order. */
const parts = (node: MessageStructureObject | undefined): MessageStructureObject[] =>
  !node ? [] : node.childNodes?.length ? node.childNodes.flatMap(parts) : [node];

const attachmentNames = (root: MessageStructureObject | undefined): string[] =>
  parts(root)
    .filter(p => p.disposition === 'attachment')
    .flatMap(p => p.dispositionParameters?.filename ?? p.parameters?.name ?? []);

/** The message's own text: its first text/plain part, else its first text/html one. */
function textPart(root: MessageStructureObject | undefined): { id: string; html: boolean } | null {
  const texts = parts(root).filter(p => p.disposition !== 'attachment');
  const plain = texts.find(p => p.type === 'text/plain');
  const found = plain ?? texts.find(p => p.type === 'text/html');
  return found ? { id: found.part ?? '1', html: !plain } : null;
}

async function readCapped(stream: NodeJS.ReadableStream, max: number): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    chunks.push(buf);
    size += buf.length;
    if (size >= max) break;
  }
  return Buffer.concat(chunks).subarray(0, max).toString('utf8');
}

/** Opens the inbox, runs `read`, and always logs out. */
async function withInbox<T>(
  creds: SmtpCredentials,
  read: (client: ImapFlow, validity: string) => Promise<T>,
): Promise<T> {
  const client = new ImapFlow({
    host: creds.imapHost,
    port: creds.imapPort,
    secure: true,
    auth: { user: creds.user, pass: creds.password },
    logger: false,
  });
  await client.connect();
  try {
    const lock = await client.getMailboxLock('INBOX');
    try {
      if (!client.mailbox) throw new Error('INBOX could not be opened');
      return await read(client, String(client.mailbox.uidValidity));
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => undefined);
  }
}

/** Reads the wanted messages of a UID range, from `fromUid` on; `lastUid` is the last one looked at. */
async function readRange(
  client: ImapFlow,
  range: string,
  wanted: Wanted,
  fromUid = 0,
): Promise<{ messages: InboxMessage[]; lastUid: number }> {
  // headers first; downloads cannot run while a fetch is being read
  const picked: { details: Details; part: ReturnType<typeof textPart>; raw: boolean }[] = [];
  let lastUid = fromUid ? fromUid - 1 : 0;
  for await (const msg of client.fetch(
    range,
    { uid: true, envelope: true, bodyStructure: true, internalDate: true, headers: HEADERS },
    { uid: true },
  )) {
    if (fromUid && msg.uid < fromUid) continue; // "n:*" returns the last message even when it is older
    lastUid = Math.max(lastUid, msg.uid);
    const details = detailsOf(msg);
    const w = wanted(details);
    if (w.want) picked.push({ details, part: textPart(msg.bodyStructure), raw: w.raw });
  }

  const messages: InboxMessage[] = [];
  for (const { details, part, raw } of picked.slice(-MAX_PER_SCAN)) {
    let text = '';
    if (raw) {
      const msg = await client.fetchOne(String(details.uid), { source: { maxLength: RAW_BYTES } }, { uid: true });
      text = msg ? (msg.source?.toString('utf8') ?? '') : '';
    } else if (part) {
      const dl = await client.download(String(details.uid), part.id, { uid: true });
      // an HTML mail is mostly markup: read more of it for the same amount of text
      const body = dl.content ? await readCapped(dl.content, part.html ? RAW_BYTES : TEXT_BYTES) : '';
      text = part.html ? mailText(body).slice(0, TEXT_BYTES) : body;
    }
    messages.push({ ...details, text });
  }
  return { messages, lastUid };
}

export function createImapReader(): InboxReader {
  return {
    scan: (creds, state, since, wanted) =>
      withInbox(creds, async (client, uidValidity) => {
        const fromUid = state && state.uidValidity === uidValidity ? state.lastUid + 1 : 0;
        let range = `${fromUid}:*`;
        if (!fromUid) {
          const found = (await client.search({ since }, { uid: true })) || [];
          if (!found.length) return { messages: [], state: { uidValidity, lastUid: state?.lastUid ?? 0 } };
          range = found.slice(-MAX_PER_SCAN).join(',');
        }
        const { messages, lastUid } = await readRange(client, range, wanted, fromUid);
        return { messages, state: { uidValidity, lastUid } };
      }),

    from: (creds, addresses, since) =>
      withInbox(creds, async client => {
        const uids = new Set<number>();
        for (let i = 0; i < addresses.length; i += SEARCH_ADDRESSES) {
          const or = addresses.slice(i, i + SEARCH_ADDRESSES).map(from => ({ from }));
          const found = await client.search({ since, or }, { uid: true });
          if (!found) throw new Error('the mail server refused the search');
          for (const uid of found) uids.add(uid);
        }
        if (!uids.size) return [];
        const range = [...uids]
          .sort((a, b) => a - b)
          .slice(-MAX_PER_SCAN)
          .join(',');
        // IMAP matches part of an address too: keep exact senders
        const wanted: Wanted = h => ({ want: !!h.from && addresses.includes(h.from), raw: false });
        return (await readRange(client, range, wanted)).messages;
      }),
  };
}
