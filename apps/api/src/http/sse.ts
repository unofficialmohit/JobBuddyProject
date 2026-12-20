import type { Request, Response } from 'express';

/**
 * Streams the live state of a running job as server-sent events: one `data: {"<field>": …}` event per change,
 * then `event: done` once it ends (the subscriber is told null) and the stream closes. With nothing running it
 * waits up to `?wait=` ms (default 5 s, at most 60 s) for it to start, so a client can open the stream right as
 * it starts the work.
 */
export function streamProgress<T>(
  req: Request,
  res: Response,
  opts: { field: string; current: () => T | null; subscribe: (fn: (value: T | null) => void) => () => void },
): void {
  const wait = Math.min(Math.max(Number(req.query.wait) || 5000, 0), 60_000);
  res.set({
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });
  res.flushHeaders();
  let seen = false;
  let closed = false;
  const send = (value: T) => res.write(`data: ${JSON.stringify({ [opts.field]: value })}\n\n`);
  const cleanup = () => {
    closed = true;
    unsubscribe();
    clearTimeout(timer);
    clearInterval(ping);
  };
  const finish = () => {
    if (closed) return;
    cleanup();
    res.write('event: done\ndata: {}\n\n');
    res.end();
  };
  const unsubscribe = opts.subscribe(value => {
    if (value === null) return finish();
    seen = true;
    send(value);
  });
  const timer = setTimeout(() => {
    if (!seen) finish();
  }, wait);
  // keeps proxies and the phone's network stack from closing a quiet stream
  const ping = setInterval(() => res.write(': ping\n\n'), 15_000);
  req.on('close', cleanup);
  const now = opts.current();
  if (now !== null) {
    seen = true;
    send(now);
  }
}
