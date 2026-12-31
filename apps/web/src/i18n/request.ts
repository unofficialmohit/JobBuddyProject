import i18next from 'i18next';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { LANGUAGE_COOKIE, toLanguage } from '@web/i18n';

/** The language of the visitor who asked for this page. */
export const requestLanguage = async () => toLanguage((await cookies()).get(LANGUAGE_COOKIE)?.value);

/**
 * `tx` for page titles and routes. The server answers many visitors at once and `tx` has one language for
 * all of them, so here the texts are tied to the request.
 */
export const requestTexts = async () => i18next.getFixedT(await requestLanguage());

/** A page's `generateMetadata`: its title from `meta.<name>`. */
export const pageTitle = (name: string) => async (): Promise<Metadata> => ({
  title: (await requestTexts())(`meta.${name}`),
});
