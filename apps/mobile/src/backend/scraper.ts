import { NativeModules } from 'react-native';

type ScraperModule = { start(port: number, token: string): Promise<boolean> };

const native = (NativeModules as { JobBuddyScraper?: ScraperModule }).JobBuddyScraper;

const PORT = 4100;
const START_TIMEOUT_MS = 10_000;
let launchToken: string | undefined;

/** A per-launch secret so only the embedded API can call the worker on 127.0.0.1. */
function randomToken(): string {
  const bytes = new Uint8Array(24);
  const webCrypto = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (webCrypto?.getRandomValues) webCrypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Starts the embedded Python scraper worker (local builds only) and returns the env the API needs to reach it.
 * Never rejects: without the native module, or if Python fails or is slow, it returns {} and the API runs
 * without the scraper sources.
 */
export async function startScraper(): Promise<Record<string, string>> {
  if (!native) {
    console.log('[scraper] no embedded Python in this build; the API starts without it');
    return {};
  }
  // one token per app launch: the worker keeps the one it started with, so a retry ("Try again") must reuse it
  launchToken ??= randomToken();
  const token = launchToken;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('timed out')), START_TIMEOUT_MS);
    });
    await Promise.race([native.start(PORT, token), timeout]);
    return { SCRAPER_URL: `http://127.0.0.1:${PORT}`, SCRAPER_TOKEN: token };
  } catch (e) {
    console.warn('[scraper] not started, continuing without it:', e instanceof Error ? e.message : e);
    return {};
  } finally {
    clearTimeout(timer);
  }
}
