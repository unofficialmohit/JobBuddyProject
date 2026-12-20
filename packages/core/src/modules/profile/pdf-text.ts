import type * as PdfJsModule from 'pdfjs-legacy';

/*
 * Plain text of a PDF, read on the server. The phone app uploads only the file (it has no PDF reader), so resumes
 * uploaded from it get their text here. pdfjs 3.11 is used because it runs on the phone's Node 18 (newer pdfjs
 * needs Node 22). It runs in this thread: loading the worker module registers it, so no worker file is fetched.
 */

type PdfJs = typeof PdfJsModule;

let loaded: Promise<PdfJs> | null = null;
function load(): Promise<PdfJs> {
  loaded ??= (async () => {
    // @ts-expect-error the worker module ships without types
    const worker = (await import('pdfjs-legacy/legacy/build/pdf.worker.js')) as unknown;
    (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = worker;
    return (await import('pdfjs-legacy/legacy/build/pdf.js')) as unknown as PdfJs;
  })();
  return loaded;
}

const MAX_PAGES = 10;

/** Typographic ligatures some PDFs use for "fi", "fl"… (what NFKC would turn them into). */
const LIGATURE_TEXT: Record<string, string> = {
  '\ufb00': 'ff',
  '\ufb01': 'fi',
  '\ufb02': 'fl',
  '\ufb03': 'ffi',
  '\ufb04': 'ffl',
  '\ufb05': 'st',
  '\ufb06': 'st',
  '\u00a0': ' ',
};
const LIGATURES = /[\ufb00-\ufb06\u00a0]/g;

/** The text of the first pages, one line per text line. Empty when the PDF has no text layer (a scan). */
export async function pdfText(bytes: Buffer): Promise<string> {
  const pdfjs = await load();
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
    useSystemFonts: false,
    disableFontFace: true,
    verbosity: 0,
  }).promise;
  try {
    const lines: string[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
      const page = await doc.getPage(n);
      // pdfjs's own normalising calls String.normalize, which needs ICU (the phone has none): ligatures below
      const content = await page.getTextContent({ disableNormalization: true });
      let line = '';
      for (const item of content.items) {
        if (!('str' in item)) continue;
        line += item.str;
        if (item.hasEOL) {
          lines.push(line);
          line = '';
        }
      }
      if (line) lines.push(line);
    }
    return lines
      .map(l =>
        l
          .replace(LIGATURES, c => LIGATURE_TEXT[c] ?? c)
          .replace(/\s+/g, ' ')
          .trim(),
      )
      .filter(Boolean)
      .join('\n');
  } finally {
    await doc.destroy();
  }
}
