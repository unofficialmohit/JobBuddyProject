import type { LogLevel, LogLine, Runtime } from '@jobbuddy/shared';
import { canDraw, openPdf } from '@core/pdf';

/* The log of one runtime as a PDF to send on: a time column, the message next to it, warnings and errors coloured. */

const MARGIN = 40;
const TIME_WIDTH = 46;
const SIZE = 8;
const INK = '#111111';
const SOFT = '#666666';
const COLOR: Record<LogLevel, string> = { info: INK, warn: '#8a5300', error: '#b3201e' };
const NAME: Record<Runtime, string> = { node: 'Node server', python: 'Python runtime' };
/** Text that goes in at most, newest lines first: a phone writes this much in a second or two. */
const MAX_CHARS = 300_000;

/** Terminal colour codes such as ESC[31m */
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;

/** Text the font can draw; letters it does not have become "?". Line breaks and indents stay. */
function drawable(text: string): string {
  let out = '';
  for (const ch of text.normalize('NFC').replace(ANSI, '').replace(/\r\n?/g, '\n').replace(/\t/g, '  ')) {
    if (ch === '\n') out += ch;
    else if (ch.charCodeAt(0) >= 32 && ch !== '\u007f') out += canDraw(ch) ? ch : '?';
  }
  return out.trimEnd();
}

export async function logsPdf(runtime: Runtime, all: LogLine[], now: Date): Promise<Buffer> {
  let first = all.length;
  for (let chars = 0; first > 0; first--) {
    chars += all[first - 1]!.message.length;
    if (chars > MAX_CHARS) break;
  }
  const lines = all.slice(first);

  const title = `${NAME[runtime]} logs`;
  const { pdf, done } = openPdf({
    size: 'A4',
    margin: MARGIN,
    title: `JobBuddy: ${title}`,
    author: 'JobBuddy',
    bufferPages: true,
  });
  const width = pdf.page.width - 2 * MARGIN;
  const bottom = pdf.page.height - MARGIN;
  const type = (font: 'regular' | 'bold', size: number, color: string) =>
    pdf.font(font).fontSize(size).fillColor(color);

  type('bold', 16, INK).text(title, MARGIN, MARGIN, { width });
  const facts = [
    'JobBuddy',
    `exported ${now.toISOString().slice(0, 16).replace('T', ' ')}`,
    `${lines.length} lines`,
    'times in UTC',
    ...(first > 0 ? [`${first} older lines left out`] : []),
  ];
  type('regular', 9, SOFT).text(facts.join('  ·  '), { width });

  let day = '';
  for (const line of lines) {
    if (line.at.slice(0, 10) !== day) {
      day = line.at.slice(0, 10);
      pdf.moveDown(0.8);
      if (pdf.y > bottom - 40) pdf.addPage();
      type('bold', 9, INK).text(day, MARGIN, pdf.y, { width });
      pdf.y += 2;
    }
    type('regular', SIZE, SOFT);
    if (pdf.y + pdf.currentLineHeight(true) > bottom) pdf.addPage();
    const y = pdf.y;
    pdf.text(line.at.slice(11, 19), MARGIN, y, { lineBreak: false });
    pdf
      .fillColor(COLOR[line.level])
      .text(drawable(line.message) || ' ', MARGIN + TIME_WIDTH, y, { width: width - TIME_WIDTH });
  }

  const pages = pdf.bufferedPageRange().count;
  for (let i = 0; i < pages; i++) {
    pdf.switchToPage(i);
    pdf.page.margins.bottom = 0; // the number sits in the margin, where text would otherwise start a new page
    type('regular', 8, SOFT).text(`${i + 1} / ${pages}`, MARGIN, pdf.page.height - 28, { width, align: 'right' });
  }
  pdf.end();
  return done;
}
