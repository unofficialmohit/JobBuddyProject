import { describe, expect, it } from 'vitest';
import { pdfText } from '@core/modules/profile/pdf-text';

/** A small PDF with one page per entry, each line drawn as its own text object. */
function pdf(pages: string[][]): Buffer {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>'];
  const kids = pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ');
  objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  pages.forEach((lines, i) => {
    const text = lines.map((l, n) => `BT /F1 12 Tf 72 ${720 - n * 20} Td (${l}) Tj ET`).join('\n');
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,
      `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    );
  });
  let out = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

describe('text of a PDF resume', () => {
  it('reads every page, one line per text line', async () => {
    const text = await pdfText(pdf([['Asha Rao', 'Mobile   engineer, Pune'], ['React Native, Node.js']]));
    expect(text).toBe('Asha Rao\nMobile engineer, Pune\nReact Native, Node.js');
  });

  it('is empty without a text layer and rejects a broken file', async () => {
    expect(await pdfText(pdf([[]]))).toBe('');
    await expect(pdfText(Buffer.from('not a pdf'))).rejects.toThrow();
  });
});
