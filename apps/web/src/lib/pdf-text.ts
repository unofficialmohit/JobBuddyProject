/**
 * Plain text of a PDF, read in the browser so the API gets the text with the file.
 * Loaded only when someone uploads a resume (pdfjs is large). Loading the worker module first makes
 * pdfjs run in this thread instead of fetching a separate worker file; resumes are a page or two.
 */
export async function pdfText(bytes: ArrayBuffer): Promise<string> {
  await import('pdfjs-dist/build/pdf.worker.min.mjs');
  const pdfjs = await import('pdfjs-dist');
  // pdfjs takes ownership of the buffer it is given (it detaches it), so give it a copy
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes.slice(0)) });
  const doc = await task.promise;
  const pages: string[] = [];
  for (let n = 1; n <= Math.min(doc.numPages, 10); n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    let line = '';
    const lines: string[] = [];
    for (const item of content.items) {
      if (!('str' in item)) continue;
      line += item.str;
      if (item.hasEOL) {
        lines.push(line.trim());
        line = '';
      } else if (item.str && !item.str.endsWith(' ')) {
        line += ' ';
      }
    }
    if (line.trim()) lines.push(line.trim());
    pages.push(lines.filter(Boolean).join('\n'));
  }
  await task.destroy();
  return pages.join('\n\n').slice(0, 50_000);
}

/** Base64 of a file's bytes, for the JSON upload. */
export function toBase64(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < view.length; i += 0x8000) binary += String.fromCharCode(...view.subarray(i, i + 0x8000));
  return btoa(binary);
}
