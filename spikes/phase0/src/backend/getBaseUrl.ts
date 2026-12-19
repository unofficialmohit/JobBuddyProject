import { API_MODE, API_URL, EMBEDDED_PORT } from '../config/api.generated';

let ready: Promise<string> | null = null;

/**
 * Resolves the backend base URL.
 * - live:  returns LIVE_API_URL immediately.
 * - local: starts the embedded Node.js server once, waits for it, then returns LOCAL_API_URL.
 */
export function getBaseUrl(): Promise<string> {
  if (API_MODE === 'live') return Promise.resolve(API_URL);
  if (!ready) {
    ready = new Promise((resolve, reject) => {
      // required lazily: in live builds the native module isn't linked at all
      const nodejs = require('nodejs-mobile-react-native').default ?? require('nodejs-mobile-react-native');
      const timer = setTimeout(() => reject(new Error('Embedded server did not start in 15 s')), 15000);
      nodejs.channel.addListener('message', (raw: string) => {
        const msg = JSON.parse(raw);
        if (msg.type === 'ready') {
          clearTimeout(timer);
          resolve(API_URL);
        } else if (msg.type === 'fatal') {
          clearTimeout(timer);
          reject(new Error(msg.error));
        }
      });
      nodejs.startWithArgs(`main.js --port=${EMBEDDED_PORT}`);
    });
  }
  return ready;
}

export { API_MODE };
