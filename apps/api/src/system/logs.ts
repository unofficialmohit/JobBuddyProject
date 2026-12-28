import { format } from 'node:util';
import type { ClearedLogs, LogLevel, LogLine, RuntimeLogs } from '@jobbuddy/shared';

/*
 * Everything this server logs since it started, kept in memory (last 2000 lines) so Settings → System can show it.
 * Secrets are removed before a line is stored, never after.
 */

const CAPACITY = 2000;
const MAX_MESSAGE = 4000;
const MASK = '[redacted]';

/** env vars whose value is a secret, by name */
const SECRET_NAME = /(KEY|SECRET|TOKEN|PASSWORD)$/i;
const NAMED_SECRETS = ['DATABASE_URL', 'JWT_SECRET', 'ENCRYPTION_KEY', 'SCRAPER_TOKEN'];
/** shorter values would blank out ordinary words ("on", "true") */
const MIN_SECRET_LENGTH = 6;

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export type Redactor = {
  /** remember the secret values in an env-like record */
  addEnv: (source: Record<string, string | undefined>) => void;
  redact: (text: string) => string;
};

export function createRedactor(): Redactor {
  const secrets = new Set<string>();
  let literal: RegExp | null = null;

  return {
    addEnv(source) {
      for (const [name, value] of Object.entries(source)) {
        if (!value || value.length < MIN_SECRET_LENGTH) continue;
        if (NAMED_SECRETS.includes(name) || SECRET_NAME.test(name)) secrets.add(value);
      }
      const ordered = [...secrets].sort((a, b) => b.length - a.length).map(escapeRegExp);
      literal = ordered.length ? new RegExp(ordered.join('|'), 'g') : null;
    },
    redact(text) {
      let out = literal ? text.replace(literal, MASK) : text;
      // postgres://user:PASSWORD@host
      out = out.replace(/(\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:)[^\s@/]+@/gi, `$1${MASK}@`);
      out = out.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, `Bearer ${MASK}`);
      // password=abc, password: abc, "password":"abc"
      out = out.replace(/(\b(?:password|passwd|pwd)["']?\s*[=:]\s*["']?)[^\s&,;"'}]+/gi, `$1${MASK}`);
      // token=abc, api_key=abc, "token":"abc"
      out = out.replace(
        /(\b(?:secret|token|api[_-]?key|access[_-]?token)["']?\s*=\s*["']?)[^\s&,;"'}]+/gi,
        `$1${MASK}`,
      );
      out = out.replace(
        /("(?:secret|token|api[_-]?key|access[_-]?token|refresh[_-]?token)"\s*:\s*")[^"]*/gi,
        `$1${MASK}`,
      );
      return out;
    },
  };
}

export type LogBuffer = {
  redactor: Redactor;
  add: (level: LogLevel, message: string) => void;
  /** lines after `after`; a cursor past the newest line means the server restarted, so everything is returned */
  since: (after: number) => RuntimeLogs;
  /** forgets every line; the numbering goes on, so cursors stay valid */
  clear: () => ClearedLogs;
};

export function createLogBuffer(now: () => Date = () => new Date()): LogBuffer {
  const redactor = createRedactor();
  const lines: LogLine[] = [];
  let seq = 0;

  return {
    redactor,
    add(level, message) {
      const text = redactor.redact(message).slice(0, MAX_MESSAGE);
      lines.push({ seq: ++seq, at: now().toISOString(), level, message: text });
      if (lines.length > CAPACITY) lines.splice(0, lines.length - CAPACITY);
    },
    since(after) {
      const reset = after > seq;
      return {
        lines: reset ? [...lines] : lines.filter(l => l.seq > after),
        nextAfter: seq,
        reset,
        available: true,
      };
    },
    clear() {
      lines.length = 0;
      return { nextAfter: seq };
    },
  };
}

type Capturable = Pick<Console, 'log' | 'info' | 'debug' | 'warn' | 'error'>;
type ProcessLike = Pick<NodeJS.Process, 'on'>;

/**
 * Copies console output, process warnings and fatal errors into the buffer. Console still prints as before, and
 * uncaughtExceptionMonitor only watches: a crash still crashes. Returns a function that puts console back.
 */
export function captureLogs(
  buffer: LogBuffer,
  target: { console: Capturable; process?: ProcessLike } = { console, process },
): () => void {
  const levels = { log: 'info', info: 'info', debug: 'info', warn: 'warn', error: 'error' } as const;
  const originals = {} as Record<keyof typeof levels, (...args: unknown[]) => void>;
  for (const method of Object.keys(levels) as (keyof typeof levels)[]) {
    const original = target.console[method].bind(target.console) as (...args: unknown[]) => void;
    originals[method] = target.console[method] as (...args: unknown[]) => void;
    target.console[method] = (...args: unknown[]) => {
      try {
        buffer.add(levels[method], format(...args));
      } catch {
        // logging must never throw into the caller
      }
      original(...args);
    };
  }
  target.process?.on('uncaughtExceptionMonitor', err => buffer.add('error', `uncaught exception: ${errorText(err)}`));
  target.process?.on('warning', w => buffer.add('warn', `${w.name}: ${w.message}`));
  return () => {
    for (const method of Object.keys(levels) as (keyof typeof levels)[]) {
      target.console[method] = originals[method];
    }
  };
}

const errorText = (err: unknown) => (err instanceof Error ? (err.stack ?? err.message) : String(err));
