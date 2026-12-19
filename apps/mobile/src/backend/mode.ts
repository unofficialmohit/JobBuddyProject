import { API_MODE, API_URL, LIVE_API_URL } from '@env';

/** 'local' when this build carries the API inside the app (scripts/api-mode.js local). */
export const apiMode: 'local' | 'live' = API_MODE === 'local' ? 'local' : 'live';

/** Where requests go: 127.0.0.1 in local mode, LIVE_API_URL otherwise (the laptop through adb reverse in debug). */
export const apiUrl = ((apiMode === 'local' ? API_URL : LIVE_API_URL) || 'http://localhost:4000').replace(/\/+$/, '');
