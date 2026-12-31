import { EMBEDDED_ENV } from '@env';
import type NodeJs from 'nodejs-mobile-react-native-reborn';

type Message = { type?: string; error?: string; id?: string; url?: string; match?: string };

/** `match`: the network response wanted; without it, the page itself. */
export type BrowseRequest = { id: string; url: string; match?: string };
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
function loadNode(): typeof NodeJs {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (require('nodejs-mobile-react-native-reborn') as { default: typeof NodeJs }).default;
}

/**
 * Starts the API inside the app once and resolves when it answers. Its settings go over the bridge in the first
 * message, not on the command line. Node.js boots while the scraper is still starting: `scraperEnv` (its URL and token)
 * is merged over the settings once it is there. A failed start can be retried.
 */
export function startEmbedded(scraperEnv: Promise<Record<string, string>>, timeoutMs = 30_000): Promise<void> {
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
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sendStart = () =>
      void scraperEnv.then(extra => {
        if (!settled) node.channel.send(JSON.stringify({ type: 'start', env: { ...env, ...extra } }));
      });
    const done = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) {
        // a retry adds its own listeners; once ready they stay, for the server's page requests
        messages.remove();
        exit.remove();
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
      if (msg.type === 'browse' && msg.id && msg.url) {
        if (browseHandler) browseHandler({ id: msg.id, url: msg.url, match: msg.match });
        else replyBrowse(msg.id, { ok: false, error: 'The in-app browser is not ready.' });
        return;
      }
      if (settled) return;
      if (msg.type === 'booted') sendStart();
      else if (msg.type === 'ready') done();
      else if (msg.type === 'fatal') done(new Error(msg.error ?? 'The server could not start.'));
    };
    // the server's own time to start: waiting for the scraper does not count
    void scraperEnv.then(() => {
      if (!settled) timer = setTimeout(() => done(new Error('The server did not start in time.')), timeoutMs);
    });

    const messages = node.channel.addListener('message', onMessage);
    // Node cannot be started twice in one app process, so only opening the app again helps
    const exit = node.addExitListener(code => {
      console.error(`[server] Node.js ended with code ${code}`);
      done(new Error('The server stopped. Close the app and open it again.'));
    });
    node.start('main.js').then(
      // after a JS reload Node is already running and will not say 'booted' again
      sendStart,
      (e: unknown) => done(e instanceof Error ? e : new Error(String(e))),
    );
  });
  return ready;
}
