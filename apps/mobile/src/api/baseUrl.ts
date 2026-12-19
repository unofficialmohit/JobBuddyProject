import { apiUrl } from '@mobile/backend/mode';

/** Where the API is (see backend/mode.ts). The rest of the app only calls this. */
export function getBaseUrl(): string {
  return apiUrl;
}
