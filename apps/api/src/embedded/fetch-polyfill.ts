import nodeFetch, { Headers, Request, Response } from 'node-fetch';

/**
 * iOS runs the embedded Node without a JIT, so WebAssembly is missing. Node's own fetch needs WebAssembly
 * (its HTTP parser) and crashes the whole app on the first request. There, fetch and its classes come from
 * node-fetch, which is plain JavaScript. Imported first by main.ts, before anything can touch fetch.
 */
if (!('WebAssembly' in globalThis)) {
  const define = (name: string, value: unknown) =>
    Object.defineProperty(globalThis, name, { value, writable: true, configurable: true, enumerable: false });
  define('fetch', nodeFetch);
  define('Headers', Headers);
  define('Request', Request);
  define('Response', Response);
}
