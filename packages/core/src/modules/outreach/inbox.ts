import { ImapFlow, type FetchMessageObject, type MessageStructureObject } from 'imapflow';
import type { StoredImapState } from '@jobbuddy/db';
import { messageIdsIn, parseHeaderBlock, type InboxHeader } from '@core/modules/outreach/tracking';
import type { SmtpCredentials } from '@core/modules/settings/service';

type InboxMessage = InboxHeader & {
  /** decoded plain text of the message, or its raw source for a bounce notice */
  text: string;
};

type InboxScan = { messages: InboxMessage[]; state: StoredImapState };

/** Reads new inbox mail. The real one speaks IMAP; tests pass a fake. */
export type InboxReader = {
  /**
   * Messages after `state` (or since `since` when there is no usable state), keeping only those `wanted` accepts,
   * and the state to pass next time.
   */
  scan(
    creds: SmtpCredentials,
    state: StoredImapState | null,
    since: Date,
    wanted: (h: InboxHeader) => { want: boolean; raw: boolean },
  ): Promise<InboxScan>;
};

const MAX_PER_SCAN = 500;
const TEXT_BYTES = 50_000;
const RAW_BYTES = 200_000;
const HEADERS = ['references', 'auto-submitted', 'content-type', 'x-autoreply', 'x-autorespond', 'precedence'];

function headerOf(msg: FetchMessageObject): InboxHeader {
  const env = msg.envelope;
  const headers = parseHeaderBlock(msg.headers?.toString('utf8') ?? '');
  const inReplyTo = env?.inReplyTo ?? null;
  const references = [...new Set([...messageIdsIn(inReplyTo ?? ''), ...messageIdsIn(headers.references ?? '')])];
  return {
    uid: msg.uid,
    from: env?.from?.[0]?.address?.toLowerCase() ?? null,
    subject: env?.subject ?? '',
    inReplyTo,
    references,
    headers,
  };
}

/** The first text/plain part that is not an attachment. */
function textPart(node: MessageStructureObject | undefined): string | null {
  if (!node) return null;
  if (node.childNodes?.length) {
    for (const child of node.childNodes) {
      const part = textPart(child);
      if (part) return part;
    }
    return null;
  }
  if (node.type === 'text/plain' && node.disposition !== 'attachment') return node.part ?? '1';
  return null;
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

export function createImapReader(): InboxReader {
  return {
    async scan(creds, state, since, wanted) {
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
          const box = client.mailbox;
          if (!box) throw new Error('INBOX could not be opened');
          const validity = String(box.uidValidity);
          const fromUid = state && state.uidValidity === validity ? state.lastUid + 1 : null;

          let range: string;
          if (fromUid) {
            range = `${fromUid}:*`;
          } else {
            const found = (await client.search({ since }, { uid: true })) || [];
            if (!found.length) return { messages: [], state: { uidValidity: validity, lastUid: state?.lastUid ?? 0 } };
            range = found.slice(-MAX_PER_SCAN).join(',');
          }

          // headers first; downloads cannot run while a fetch is being read
          const picked: { header: InboxHeader; part: string | null; raw: boolean }[] = [];
          let lastUid = fromUid ? fromUid - 1 : 0;
          for await (const msg of client.fetch(
            range,
            { uid: true, envelope: true, bodyStructure: true, headers: HEADERS },
            { uid: true },
          )) {
            if (fromUid && msg.uid < fromUid) continue; // "n:*" returns the last message even when it is older
            lastUid = Math.max(lastUid, msg.uid);
            const header = headerOf(msg);
            const w = wanted(header);
            if (w.want) picked.push({ header, part: textPart(msg.bodyStructure), raw: w.raw });
          }

          const messages: InboxMessage[] = [];
          for (const p of picked.slice(-MAX_PER_SCAN)) {
            let text = '';
            if (p.raw) {
              const msg = await client.fetchOne(
                String(p.header.uid),
                { source: { maxLength: RAW_BYTES } },
                { uid: true },
              );
              text = msg ? (msg.source?.toString('utf8') ?? '') : '';
            } else if (p.part) {
              const dl = await client.download(String(p.header.uid), p.part, { uid: true });
              text = dl.content ? await readCapped(dl.content, TEXT_BYTES) : '';
            }
            messages.push({ ...p.header, text });
          }
          return { messages, state: { uidValidity: validity, lastUid } };
        } finally {
          lock.release();
        }
      } finally {
        await client.logout().catch(() => undefined);
      }
    },
  };
}
