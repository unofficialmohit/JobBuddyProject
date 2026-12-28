import { aboutArea } from '@mobile/i18n/fr/about';
import { accountArea } from '@mobile/i18n/fr/accountArea';
import { base } from '@mobile/i18n/fr/base';
import { campaignArea } from '@mobile/i18n/fr/campaignArea';
import { conversationArea } from '@mobile/i18n/fr/conversationArea';
import { findersArea } from '@mobile/i18n/fr/finders';
import { jobsArea } from '@mobile/i18n/fr/jobsArea';
import { manageArea } from '@mobile/i18n/fr/manageArea';
import { outreachArea } from '@mobile/i18n/fr/outreachArea';
import { placeholdersArea } from '@mobile/i18n/fr/placeholders';
import { resumesArea } from '@mobile/i18n/fr/resumesArea';
import { jobToolsArea } from '@mobile/i18n/fr/jobTools';
import { siteScanArea } from '@mobile/i18n/fr/siteScan';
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
  ...siteScanArea,
  ...aboutArea,
  ...conversationArea,
} satisfies Strings;
