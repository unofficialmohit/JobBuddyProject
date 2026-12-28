import { describe, expect, it } from 'vitest';
import { linkParts, replySubject, splitReply } from '@jobbuddy/shared';
import { bounceReason, mailText } from '@core/modules/outreach/tracking';

const quoted = (body: string) => splitReply(body).quoted.split('\n')[0];

describe('a reply and the older email under it', () => {
  it('finds the quote in the ways mail programs write it', () => {
    expect(
      splitReply(
        'Sounds good.\n\nOn Mon, 21 Dec 2026 at 10:31, Asha Rao <asha@mail.com> wrote:\n\n> Hi Nina,\n>\n> Hello',
      ),
    ).toEqual({
      text: 'Sounds good.',
      quoted: 'On Mon, 21 Dec 2026 at 10:31, Asha Rao <asha@mail.com> wrote:\n\n> Hi Nina,\n>\n> Hello',
    });
    // wrapped before "wrote:", and in the middle of the address
    expect(quoted('Yes\r\n\r\nOn Mon, 21 Dec 2026 at 10:31, Asha Rao <asha@mail.com>\r\nwrote:\r\n\r\n> Hi')).toMatch(
      /^On Mon/,
    );
    expect(quoted('Oui\n\nLe lun. 21 déc. 2026 à 10:31, Asha Rao <\nasha@mail.com> a écrit :\n\n> Bonjour')).toMatch(
      /^Le lun/,
    );
    // another language, no English words
    expect(quoted('हाँ\n\nसोम, 21 दिस॰ 2026 को 10:31 बजे Asha Rao <asha@mail.com> ने लिखा:\n> नमस्ते')).toMatch(/^सोम/);
    // Outlook marks no line
    expect(quoted('Fine.\n\nFrom: Asha Rao <asha@mail.com>\nSent: Monday\nTo: Nina\nSubject: Role\n\nHi Nina')).toMatch(
      /^From:/,
    );
    expect(quoted('Fine.\n\n-----Original Message-----\nHi Nina')).toMatch(/^-----Original/);
    expect(quoted('Fine.\n________________________________\nHi Nina')).toMatch(/^____/);
  });

  it('never hides what the sender wrote', () => {
    // a short answer right above the quote, ending in a colon
    expect(splitReply('Please send:\n> your CV')).toEqual({ text: 'Please send:', quoted: '> your CV' });
    for (const mail of [
      'My answers:\n\n> Are you free on Monday?\nYes, after 4.\n\n> And Tuesday?\nNo.', // between the quoted lines
      '> Are you free on Monday?\n\nYes, after 4.', // below them
      '> only a quote',
      'On Monday I am free.\nOn Tuesday too.',
      'From: here it is a ten minute walk.',
    ])
      expect(splitReply(mail)).toEqual({ text: mail, quoted: '' });
  });

  it('adds "Re:" once', () => {
    expect(replySubject('Role at Acme')).toBe('Re: Role at Acme');
    expect(replySubject('RE: Role at Acme')).toBe('RE: Role at Acme');
  });

  it('reads a mail that is only HTML, and why a mail bounced', () => {
    const html =
      '<html><head><title>x</title><style>p { color: red }</style></head><body><p>Hi Asha,</p><p>Can you talk at 4&nbsp;pm?<br>Nina</p></body></html>';
    const text = mailText(html);
    expect(text).toMatch(/Hi Asha,\s+Can you talk at 4 pm\?\nNina/);
    expect(text).not.toMatch(/color|<|x\n/);
    expect(bounceReason('Status: 5.2.2\nDiagnostic-Code: smtp; 552 5.2.2 The mailbox\n is full\nLast-Attempt: x')).toBe(
      '552 5.2.2 The mailbox is full',
    );
    expect(bounceReason('Action: failed')).toBeNull();
  });

  it('keeps where a link of an HTML mail goes', () => {
    const link = (href: string, inner: string) =>
      `<p>See <a class="b" href="${href}" target="_blank">${inner}</a>.</p>`;
    expect(mailText(link('https://cal.example/nina?a=1&amp;b=2', '<b>my calendar</b>'))).toBe(
      'See my calendar (https://cal.example/nina?a=1&b=2).',
    );
    // it already says the address; a logo has no words
    expect(mailText(link('https://acme.dev/', 'acme.dev'))).toBe('See acme.dev.');
    expect(mailText(link('https://acme.dev', '<img src="x.png">'))).toBe('See .');
    expect(mailText(link('mailto:nina@acme.dev', 'Write to me'))).toBe('See Write to me.');
    expect(mailText('<p>We need <b>H</b>ermes, <i>not</i><br>JSC</p>')).toBe('We need Hermes, not\nJSC');
  });

  it('does not hang on markup that never closes', () => {
    for (const piece of ['<', '<p ', '<!--']) expect(mailText(piece.repeat(60_000))).toContain('<');
  });

  it('finds the addresses in a text', () => {
    const urls = (text: string) => {
      const found = linkParts(text);
      expect(found.map(p => p.text).join('')).toBe(text); // nothing is lost
      return found.filter(p => p.url).map(p => p.text);
    };
    expect(urls('Book it here: https://cal.example/nina?a=1&b=2. Or (https://acme.dev), thanks!')).toEqual([
      'https://cal.example/nina?a=1&b=2',
      'https://acme.dev',
    ]);
    expect(urls('https://en.example/wiki/Ada_(name) and <http://b.example/>')).toEqual([
      'https://en.example/wiki/Ada_(name)',
      'http://b.example/',
    ]);
    expect(urls('No address, not even https:// alone')).toEqual([]);
  });
});
