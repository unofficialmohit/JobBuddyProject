/** The nodejs-mobile bridge module, provided by the phone's Node runtime (not an npm package). */
declare module 'rn-bridge' {
  const bridge: {
    channel: { on(event: 'message', listener: (raw: string) => void): void; send(message: string): void };
    app: { datadir(): string };
  };
  export default bridge;
}
