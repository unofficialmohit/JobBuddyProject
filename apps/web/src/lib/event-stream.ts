/**
 * Opens a live progress stream (server-sent events) through the web app's API proxy, which adds the session
 * from its cookie. Calls onData with each event, then onDone once the server sends `event: done` or the stream
 * fails; the browser's own reconnect is not used. Returns a function that closes it.
 */
export function openEventStream(
  path: string,
  handlers: { onData: (data: unknown) => void; onDone: () => void },
): () => void {
  const source = new EventSource(`/api/v1${path}`);
  let finished = false;
  const done = () => {
    if (finished) return;
    finished = true;
    source.close();
    handlers.onDone();
  };
  source.onmessage = e => {
    try {
      handlers.onData(JSON.parse(e.data as string));
    } catch {
      // a malformed event is skipped
    }
  };
  source.addEventListener('done', done);
  source.onerror = done;
  return () => {
    finished = true;
    source.close();
  };
}
