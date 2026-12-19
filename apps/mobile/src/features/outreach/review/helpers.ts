import { num } from '@mobile/lib/format';
import { tx } from '@mobile/i18n';

/** "1 draft" / "3 drafts" from a key pair `${base}One` / `${base}Many` that takes {{n}}. */
export const count = (n: number, base: string) => tx(`${base}${n === 1 ? 'One' : 'Many'}`, { n: num(n) });
