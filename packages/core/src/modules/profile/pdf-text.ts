import type * as PdfJsModule from 'pdfjs-dist';

/*
 * Plain text of a PDF, read on the server. The phone app uploads only the file (it has no PDF reader), so resumes
 * uploaded from it get their text here. pdfjs's "legacy" build is the one for Node. It runs in this thread: loading
 * the worker module registers it, so no worker file is fetched.
 */

type PdfJs = typeof PdfJsModule;

let loaded: Promise<PdfJs> | null = null;
function load(): Promise<PdfJs> {
  loaded ??= (async () => {
    // @ts-expect-error the worker module ships without types
    await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
    return import('pdfjs-dist/legacy/build/pdf.mjs');
  })();
  return loaded;
}

const MAX_PAGES = 10;

/** The text of the first pages, one line per text line. Empty when the PDF has no text layer (a scan). */
export async function pdfText(bytes: Buffer): Promise<string> {
  const pdfjs = await load();
  const task = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: false,
    disableFontFace: true,
    verbosity: 0,
  });
  try {
    const doc = await task.promise;
    const lines: string[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
      const page = await doc.getPage(n);
      // pdfjs also normalises the text: ligatures such as "ﬁ" become plain letters
      const content = await page.getTextContent();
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
      .map(l => l.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join('\n');
  } finally {
    await task.destroy();
  }
}
