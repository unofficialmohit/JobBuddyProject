import i18next from 'i18next';
import { formatPostedAt, type JobView, type ResumeView, type WorkMode } from '@jobbuddy/shared';
import { tx } from '@mobile/i18n';

const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const dateYearFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });
const numberFmt = new Intl.NumberFormat('en-IN');

/** A posting's text without the empty lines web pages leave in it: none before a bullet, one between paragraphs. */
export const tidyText = (text: string) =>
  text
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+\n/g, '\n')
    .replace(/\n{2,}(?=[^\S\n]*[•●▪◦‣·*–-][^\S\n])/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

export const num = (n: number) => numberFmt.format(n);

/** "12 Dec", or "12 Dec 2025" outside the current year. */
export function day(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return (d.getFullYear() === new Date().getFullYear() ? dateFmt : dateYearFmt).format(d);
}

/** A resume's file name, and on the next line its size and date. */
export const fileInfo = (r: Pick<ResumeView, 'fileName' | 'sizeBytes' | 'createdAt'>) =>
  tx('resumes.previewBody', { file: r.fileName, size: (r.sizeBytes / 1024).toFixed(0), date: day(r.createdAt) });

/** "Today 3:40 pm", "Yesterday 9:05 am" or "12 Dec 3:40 pm". */
export function dayTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  const label = same(d, today) ? 'Today' : same(d, yesterday) ? 'Yesterday' : day(iso);
  return `${label} ${timeFmt.format(d)}`;
}

/** "19 Dec 2026, 3:45 PM" in the app's language and the device's timezone; date only when the source gave no time. */
export const postedOn = (iso: string | null | undefined) =>
  formatPostedAt(iso, i18next.language === 'en' ? 'en-IN' : i18next.language);

/** "3 days ago", "just now"; for posting dates. */
export function ago(iso: string | null | undefined): string {
  if (!iso) return '';
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  return months === 1 ? 'a month ago' : `${months} months ago`;
}

export const WORK_MODE_LABEL: Record<WorkMode, string> = { remote: 'Remote', hybrid: 'Hybrid', office: 'On-site' };

function money(n: number, currency: string): string {
  if (currency === 'INR' && n >= 100_000) return `₹${(n / 100_000).toFixed(n % 100_000 ? 1 : 0)} L`;
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${currency} ${num(n)}`;
  }
}

/** "₹18 L – ₹24 L a year"; empty when the posting gives no pay. */
export function salary(s: JobView['salary']): string {
  if (!s || (s.min == null && s.max == null)) return '';
  const c = s.currency ?? 'INR';
  const range =
    s.min != null && s.max != null && s.min !== s.max
      ? `${money(s.min, c)} – ${money(s.max, c)}`
      : money((s.min ?? s.max)!, c);
  return s.period ? `${range} a ${s.period}` : range;
}

/** "1 job", "3 jobs": `noun` names an entry under `nouns` in the strings, which holds the one and many forms. */
export const plural = (n: number, noun: string) => `${num(n)} ${tx(`nouns.${noun}.${n === 1 ? 'one' : 'many'}`)}`;
