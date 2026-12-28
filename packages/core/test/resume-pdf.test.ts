import { describe, expect, it } from 'vitest';
import { addedFacts, promptForOtherAi } from '@core/modules/ai/optimize';
import { pdfText } from '@core/modules/profile/pdf-text';
import { contactLink, resumePdf, type ResumeDoc, type ResumeItem } from '@core/modules/profile/resume-pdf';

const item = (over: Partial<ResumeItem>): ResumeItem => ({
  title: '',
  org: '',
  place: '',
  dates: '',
  text: '',
  bullets: [],
  ...over,
});
const doc = (over: Partial<ResumeDoc> = {}): ResumeDoc => ({
  name: 'Asha Rao',
  headline: 'React Native Developer',
  contact: ['asha@mail.com', '+91 98765 43210', 'github.com/asha'],
  sections: [
    { heading: 'Skills', text: '', items: [item({ title: 'Mobile', text: 'React Native, TypeScript' })] },
    {
      heading: 'Experience',
      text: '',
      items: [
        item({
          title: 'Mobile Engineer',
          org: 'Ridely',
          place: 'Pune',
          dates: 'Jan 2023 - Present',
          bullets: ['• Built the rider app → 12,000 riders', '★ Earns ₹5 crore a year'],
        }),
      ],
    },
  ],
  ...over,
});

describe('resume PDF', () => {
  it('has text that software can read, in reading order', async () => {
    const file = await resumePdf(doc());
    expect(file.subarray(0, 5).toString()).toBe('%PDF-');
    const text = await pdfText(file);
    const order = [
      'Asha Rao',
      'React Native Developer',
      'asha@mail.com | +91 98765 43210 | github.com/asha',
      'Skills',
      'Mobile: React Native, TypeScript',
      'Experience',
      'Mobile Engineer',
      'Jan 2023 - Present',
      'Ridely, Pune',
      'Built the rider app -> 12,000 riders', // the arrow has no shape in the font
      'Earns ₹5 crore a year', // neither has the star
    ];
    let at = -1;
    for (const part of order) {
      const next = text.indexOf(part, at + 1);
      expect(next, `${part} in:\n${text}`).toBeGreaterThan(at);
      at = next;
    }
  });

  it('writes other alphabets the font has, and refuses letters it has not', async () => {
    expect(await pdfText(await resumePdf(doc({ name: 'Иван Петров', headline: 'Développeur à Łódź' })))).toMatch(
      /Иван Петров\nDéveloppeur à Łódź/,
    );
    await expect(resumePdf(doc({ headline: '開発者 Asha' }))).rejects.toThrow('letters: 開発者');
  });

  it('continues a long resume on further pages without losing a line', async () => {
    const bullets = Array.from({ length: 120 }, (_, i) => `Point number ${i + 1} of the work`);
    const long = doc({
      sections: [{ heading: 'Experience', text: '', items: [item({ title: 'Engineer', bullets })] }],
    });
    for (const paper of ['A4', 'LETTER'] as const) {
      const file = await resumePdf(long, paper);
      const text = await pdfText(file);
      expect(bullets.filter(b => !text.includes(b))).toEqual([]);
      const pages = file.toString('latin1').match(/\/Type \/Page\b/g)!.length;
      expect(pages).toBeGreaterThan(1);
      expect(pages).toBeLessThan(5); // no empty ones
    }
  });

  it('links contact details', () => {
    expect(contactLink('asha@mail.com')).toBe('mailto:asha@mail.com');
    expect(contactLink('linkedin.com/in/asha')).toBe('https://linkedin.com/in/asha');
    expect(contactLink('https://asha.dev')).toBe('https://asha.dev');
    for (const plain of ['Pune, India', '+91 98765 43210', 'Pune']) expect(contactLink(plain)).toBeNull();
  });
});

describe('what an AI added to a resume', () => {
  const before =
    'Asha Rao, asha@mail.com, github.com/asha\nReact Native, TypeScript\nBuilt an app for 12,000 riders, 2023 - Present';

  it('lists numbers, links and skills that are not in the original', () => {
    expect(addedFacts(before, doc({ sections: [] }))).toEqual(['+91 98765 43210']); // the phone is not in this one
    const added = doc({
      contact: ['asha@mail.com', 'https://github.com/asha/', 'asha.dev/cv', 'www.asha.dev'],
      sections: [
        {
          heading: 'Experience',
          text: '',
          items: [item({ title: 'Engineer', bullets: ['App for 12000 riders', 'Cut crashes by 40%', 'Wrote Kotlin'] })],
        },
      ],
    });
    const found = addedFacts(before, added);
    expect(found).toContain('Cut crashes by 40%');
    expect(found).toContain('www.asha.dev');
    expect(found).toContain('Kotlin');
    expect(found).not.toContain('App for 12000 riders'); // the same number, written another way
    expect(found).not.toContain('https://github.com/asha/');
  });

  it('the prompt for another AI holds the job, the resume and what was missing', () => {
    const prompt = promptForOtherAi(
      { job: { title: 'Engineer', company: 'Acme', description: 'Needs Kotlin.' }, resumeText: before, match: null },
      '- Lead with the rider app.',
    );
    for (const part of ['Engineer', 'Acme', 'Needs Kotlin.', '12,000 riders', '- Lead with the rider app.'])
      expect(prompt).toContain(part);
  });
});
