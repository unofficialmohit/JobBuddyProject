import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { create as openFont, type Font } from 'fontkit';
import PDFDocument from 'pdfkit';

/* What every PDF of the app shares: Noto Sans (Latin, Cyrillic, Greek and Devanagari letters) and collecting the file. */

type Weight = 'regular' | 'bold';

const require = createRequire(import.meta.url);
const FONTS: Record<Weight, () => string> = {
  regular: () => require.resolve('@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf'),
  bold: () => require.resolve('@expo-google-fonts/noto-sans/700Bold/NotoSans_700Bold.ttf'),
};
const BUNDLED: Record<Weight, string> = { regular: 'NotoSans_400Regular.ttf', bold: 'NotoSans_700Bold.ttf' };

/** The font package's file, or its copy next to the phone's bundle (which has no node_modules). */
function fontPath(weight: Weight): string {
  const bundled = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fonts', BUNDLED[weight]);
  return fs.existsSync(bundled) ? bundled : FONTS[weight]();
}

let opened: Font | null = null;
function regularFont(): Font {
  if (opened) return opened;
  const font = openFont(fs.readFileSync(fontPath('regular')));
  if (!('hasGlyphForCodePoint' in font)) throw new Error('The PDF font file is a collection, not one font');
  return (opened = font);
}

/** Whether the font has a shape for this character. */
export const canDraw = (char: string): boolean => regularFont().hasGlyphForCodePoint(char.codePointAt(0)!);

export type PdfOptions = {
  size: 'A4' | 'LETTER';
  margin: number;
  title: string;
  author: string;
  /** keeps the pages open until the end, for page numbers */
  bufferPages?: boolean;
};

/** An open PDF with the fonts "regular" and "bold". Call `pdf.end()`, then `done` has the file. */
export function openPdf({ title, author, ...options }: PdfOptions) {
  // no default font: pdfkit would keep it under its path and then open "regular" from disk at every switch
  const pdf = new PDFDocument({ ...options, font: '', info: { Title: title, Author: author } });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    pdf.on('data', (c: Buffer) => chunks.push(c));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
  });
  pdf.registerFont('regular', fontPath('regular'));
  pdf.registerFont('bold', fontPath('bold'));
  pdf.font('regular');
  return { pdf, done };
}
