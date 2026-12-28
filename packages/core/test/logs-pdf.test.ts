import { describe, expect, it } from 'vitest';
import type { LogLine } from '@jobbuddy/shared';
import { pdfText } from '@core/modules/profile/pdf-text';
import { logsPdf } from '@core/modules/system/logs-pdf';

const now = new Date('2026-12-28T09:30:00Z');
const line = (seq: number, message: string, over: Partial<LogLine> = {}): LogLine => ({
  seq,
  at: '2026-12-28T09:15:02.120Z',
  level: 'info',
  message,
  ...over,
});

describe('logs PDF', () => {
  it('has the title, the day, times and messages as text', async () => {
    const file = await logsPdf(
      'node',
      [
        line(1, 'GET /api/v1/jobs 200 12ms', { at: '2026-12-27T23:59:58.000Z' }),
        line(2, '\u001b[31mfailed\u001b[0m: नमस्ते 你', { level: 'error' }),
        line(3, 'Error: x\n\tat run (main.js:1)'),
        line(4, ''),
      ],
      now,
    );
    const text = await pdfText(file);
    for (const part of [
      'Node server logs',
      'exported 2026-12-28 09:30',
      '2026-12-27',
      '23:59:58',
      'GET /api/v1/jobs 200 12ms',
      'failed: ',
      'at run (main.js:1)',
      '1 / 1',
    ])
      expect(text).toContain(part);
    expect(text).not.toContain('[31m');
  });

  it('is a valid file without any lines', async () => {
    expect(await pdfText(await logsPdf('python', [], now))).toContain('Python runtime logs');
  });

  it('numbers its pages and leaves out the oldest lines of a huge log', async () => {
    const many = Array.from({ length: 2000 }, (_, i) => line(i + 1, `line-${i + 1} ${'word '.repeat(60)}`));
    const text = await pdfText(await logsPdf('node', many, now)); // its first 10 pages
    const [, kept, left] = /(\d+) lines.*?(\d+) older lines left out/s.exec(text) ?? [];
    expect(Number(kept)).toBeGreaterThan(500);
    expect(Number(kept) + Number(left)).toBe(2000);
    expect(text).toContain(`line-${Number(left) + 1} `);
    expect(text).not.toContain(`line-${left} `);
    expect(text).toMatch(/2 \/ \d+/);
  }, 30_000);
});
