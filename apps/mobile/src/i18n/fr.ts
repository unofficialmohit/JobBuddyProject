import { accountArea } from '@mobile/i18n/fr/accountArea';
import { base } from '@mobile/i18n/fr/base';
import { campaignArea } from '@mobile/i18n/fr/campaignArea';
import { findersArea } from '@mobile/i18n/fr/finders';
import { jobsArea } from '@mobile/i18n/fr/jobsArea';
import { manageArea } from '@mobile/i18n/fr/manageArea';
import { outreachArea } from '@mobile/i18n/fr/outreachArea';
import { placeholdersArea } from '@mobile/i18n/fr/placeholders';
import { resumesArea } from '@mobile/i18n/fr/resumesArea';
import { jobToolsArea } from '@mobile/i18n/fr/jobTools';
import { systemArea } from '@mobile/i18n/fr/systemArea';
import type { Strings } from '@mobile/i18n/types';

/** French strings. */
export const fr = {
  ...base,
  ...jobsArea,
  ...outreachArea,
  ...campaignArea,
  ...manageArea,
  ...systemArea,
  ...accountArea,
  ...placeholdersArea,
  ...findersArea,
  ...resumesArea,
  ...jobToolsArea,
} satisfies Strings;
