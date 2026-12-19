import type { en } from '@mobile/i18n/en';

type DeepStrings<T> = { [K in keyof T]: T[K] extends string ? string : DeepStrings<T[K]> };

/** The shape every translation must fill: the same keys as English, every value a string. */
export type Strings = DeepStrings<typeof en>;
