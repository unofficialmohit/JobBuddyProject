import { AppError } from '@core/errors';
import { canDraw, openPdf } from '@core/pdf';

/*
 * A resume as a PDF: one column, plain headings and real text, which both recruiters and the software that
 * filters applications can read. Noto Sans covers Latin, Cyrillic, Greek and Devanagari letters.
 */

export type ResumeItem = {
  title: string;
  /** employer, school or client */
  org: string;
  place: string;
  dates: string;
  text: string;
  bullets: string[];
};
type ResumeSection = { heading: string; text: string; items: ResumeItem[] };
export type ResumeDoc = {
  name: string;
  headline: string;
  /** email, phone, city, links */
  contact: string[];
  sections: ResumeSection[];
};

/** Symbols resumes use that the font has no shape for, and their plain form. */
const PLAIN: Record<string, string> = { '→': '->', '⇒': '=>', '←': '<-', '≥': '>=', '≤': '<=', '≈': '~', '−': '-' };

/** Text the font can draw. Unknown symbols (icons, stars, check marks) are left out; unknown letters are an error. */
function drawable(text: string): string {
  let out = '';
  let unknown = '';
  for (const ch of text.normalize('NFC').replace(/[\u00ad\u200b\ufeff]/g, '')) {
    if (/\s/.test(ch)) out += ' ';
    else if (canDraw(ch)) out += ch;
    else if (PLAIN[ch]) out += PLAIN[ch];
    else if (/[\p{L}\p{N}]/u.test(ch)) unknown += ch;
  }
  if (unknown)
    throw new AppError(
      'VALIDATION',
      `The app cannot make a PDF with these letters: ${[...unknown].slice(0, 10).join('')}`,
    );
  return out.replace(/ {2,}/g, ' ').trim();
}

const drawableDoc = (doc: ResumeDoc): ResumeDoc => ({
  name: drawable(doc.name),
  headline: drawable(doc.headline),
  contact: doc.contact.map(drawable).filter(Boolean),
  sections: doc.sections.map(s => ({
    heading: drawable(s.heading),
    text: drawable(s.text),
    items: s.items.map(i => ({
      title: drawable(i.title),
      org: drawable(i.org),
      place: drawable(i.place),
      dates: drawable(i.dates),
      text: drawable(i.text),
      // a model may put its own bullet or dash in front
      bullets: i.bullets.map(b => drawable(b).replace(/^[•·*–—-]\s+/, '')).filter(Boolean),
    })),
  })),
});

/** The link behind a contact detail, if it is an email address or a web address. */
export function contactLink(value: string): string | null {
  const v = value.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return `mailto:${v}`;
  if (/^https?:\/\/\S+$/i.test(v)) return v;
  return /^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(v) ? `https://${v}` : null;
}

const MARGIN = 50;
const INK = '#111111';
const SOFT = '#444444';
const RULE = '#bbbbbb';
const LINE_GAP = 1.5;

export async function resumePdf(source: ResumeDoc, paper: 'A4' | 'LETTER' = 'A4'): Promise<Buffer> {
  const resume = drawableDoc(source);
  const { pdf, done } = openPdf({
    size: paper,
    margin: MARGIN,
    title: `${resume.name} - Resume`,
    author: resume.name,
  });

  const width = pdf.page.width - 2 * MARGIN;
  const bottom = pdf.page.height - MARGIN;
  const type = (font: 'regular' | 'bold', size: number, color = INK) => pdf.font(font).fontSize(size).fillColor(color);
  /** Starts a new page when fewer than `height` points are left, so a heading never stands alone at the bottom. */
  const keep = (height: number) => {
    if (pdf.y + height > bottom) pdf.addPage();
  };
  const paragraph = (text: string) => {
    type('regular', 10).text(text, MARGIN, pdf.y, { width, lineGap: LINE_GAP });
  };

  type('bold', 20).text(resume.name, MARGIN, MARGIN, { width });
  if (resume.headline) type('regular', 11.5, SOFT).text(resume.headline, { width });
  if (resume.contact.length) {
    pdf.moveDown(0.25);
    type('regular', 9.5, SOFT);
    resume.contact.forEach((value, i) => {
      const last = i === resume.contact.length - 1;
      pdf.text(value, { width, continued: !last, link: contactLink(value) });
      if (!last) pdf.text('  |  ', { continued: true, link: null });
    });
  }

  const bullet = (text: string) => {
    type('regular', 10);
    keep(pdf.currentLineHeight(true) * 1.5);
    const y = pdf.y;
    pdf.text('•', MARGIN + 2, y, { lineBreak: false });
    pdf.text(text, MARGIN + 13, y, { width: width - 13, lineGap: LINE_GAP });
  };

  const item = (it: ResumeItem) => {
    // "Languages: Hindi, English" on one line
    if (it.title && it.text && !it.org && !it.dates && !it.place && !it.bullets.length) {
      type('bold', 10).text(`${it.title}: `, MARGIN, pdf.y, { width, continued: true, lineGap: LINE_GAP });
      type('regular', 10).text(it.text, { lineGap: LINE_GAP });
      return;
    }
    keep(48);
    const title = it.title || it.org;
    const under = [it.title ? it.org : '', it.place].filter(Boolean).join(', ');
    if (title || it.dates) {
      const y = pdf.y;
      const dates = type('regular', 9.5, SOFT).widthOfString(it.dates);
      type('bold', 10.5).text(title || ' ', MARGIN, y, { width: width - (it.dates ? dates + 14 : 0) });
      const after = pdf.y;
      if (it.dates) type('regular', 9.5, SOFT).text(it.dates, MARGIN + width - dates, y + 1, { lineBreak: false });
      pdf.y = after;
    }
    if (under) type('regular', 10, SOFT).text(under, MARGIN, pdf.y, { width });
    if (it.text) paragraph(it.text);
    it.bullets.forEach(bullet);
  };

  for (const section of resume.sections) {
    pdf.moveDown(0.9);
    keep(64);
    type('bold', 11.5).text(section.heading, MARGIN, pdf.y, { width });
    const y = pdf.y + 1;
    pdf
      .moveTo(MARGIN, y)
      .lineTo(MARGIN + width, y)
      .lineWidth(0.6)
      .strokeColor(RULE)
      .stroke();
    pdf.y = y + 5;
    if (section.text) paragraph(section.text);
    section.items.forEach((it, i) => {
      if (i > 0 || section.text) pdf.y += it.bullets.length || it.org || it.dates ? 6 : 1;
      item(it);
    });
  }
  pdf.end();
  return done;
}
