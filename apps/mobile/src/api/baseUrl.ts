import { LIVE_API_URL } from '@env';

/**
 * Where the API is. Debug builds use the laptop through `adb reverse` (LIVE_API_URL in .env).
 * Phase 7 adds the embedded server (LOCAL_API_URL); the rest of the app only calls this.
 */
export function getBaseUrl(): string {
  return (LIVE_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
}
