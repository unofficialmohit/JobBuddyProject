import { EMBEDDED_ENV } from '@env';
import type { NodeJs } from 'nodejs-mobile-react-native';

type Message = { type?: string; error?: string; id?: string; url?: string; match?: string };

export type BrowseRequest = { id: string; url: string; match: string };
let browseHandler: ((req: BrowseRequest) => void) | null = null;

/** The hidden browser registers here to receive the server's page requests. */
export function onBrowse(handler: ((req: BrowseRequest) => void) | null) {
  browseHandler = handler;
}

/** Answers a page request from the server. */
export function replyBrowse(id: string, result: { ok: true; body: string } | { ok: false; error: string }) {
  loadNode().channel.send(JSON.stringify({ type: 'browse-result', id, ...result }));
}

let ready: Promise<void> | null = null;

/** The native module is linked only in local builds, so it is loaded only when one asks for it. */
function loadNode(): NodeJs {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('nodejs-mobile-react-native') as { default?: NodeJs } & NodeJs;
  return mod.default ?? mod;
}

/**
 * Starts the API inside the app once and resolves when it answers. Its settings go over the bridge in the first
 * message, not on the command line. `extraEnv` (the scraper's URL and token) is merged over them. A failed start can be retried.
 */
export function startEmbedded(timeoutMs = 30_000, extraEnv: Record<string, string> = {}): Promise<void> {
  if (ready) return ready;
  ready = new Promise<void>((resolve, reject) => {
    if (!EMBEDDED_ENV)
      return reject(new Error('This build has no server settings. Rebuild with scripts/api-mode.js local.'));
    const node = loadNode();
    let env: Record<string, string>;
    try {
      env = JSON.parse(atob(EMBEDDED_ENV)) as Record<string, string>;
    } catch {
      return reject(new Error('The server settings in this build are unreadable.'));
    }
    env = { ...env, ...extraEnv };
    const sendStart = () => node.channel.send(JSON.stringify({ type: 'start', env }));

    // the bridge's channel has no working removeListener, so the listener stays and ignores later messages
    let settled = false;
    const done = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) {
        ready = null;
        reject(error);
      } else resolve();
    };
    const onMessage = (raw: unknown) => {
      let msg: Message;
      try {
        msg = (typeof raw === 'string' ? JSON.parse(raw) : raw) as Message;
      } catch {
        return;
      }
      if (msg.type === 'browse' && msg.id && msg.url && msg.match) {
        if (browseHandler) browseHandler({ id: msg.id, url: msg.url, match: msg.match });
        else replyBrowse(msg.id, { ok: false, error: 'The in-app browser is not ready.' });
        return;
      }
      if (settled) return;
      if (msg.type === 'booted') sendStart();
      else if (msg.type === 'ready') done();
      else if (msg.type === 'fatal') done(new Error(msg.error ?? 'The server could not start.'));
    };
    const timer = setTimeout(() => done(new Error('The server did not start in time.')), timeoutMs);

    node.channel.addListener('message', onMessage);
    node.start('main.js');
    // after a JS reload Node is already running and will not say 'booted' again
    sendStart();
  });
  return ready;
}
