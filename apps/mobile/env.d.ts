declare module '@env' {
  /** The API the app talks to: the laptop in debug (adb reverse), a hosted https API later. */
  export const LIVE_API_URL: string | undefined;
}
