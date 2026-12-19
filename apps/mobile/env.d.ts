declare module '@env' {
  /** The API the app talks to in live mode: the laptop in debug (adb reverse), a hosted https API later. */
  export const LIVE_API_URL: string | undefined;
  /** Set by scripts/api-mode.js (.env.build): 'local' runs the API inside the app. Absent in plain debug runs. */
  export const API_MODE: 'local' | 'live' | undefined;
  /** The URL for the chosen mode (LOCAL_API_URL in local mode). */
  export const API_URL: string | undefined;
  /** local mode only: the embedded server's settings, base64 JSON. Sent to it over the bridge, never logged. */
  export const EMBEDDED_ENV: string | undefined;
}
