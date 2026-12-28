import { aboutArea } from '@mobile/i18n/es/about';
import { accountArea } from '@mobile/i18n/es/accountArea';
import { base } from '@mobile/i18n/es/base';
import { campaignArea } from '@mobile/i18n/es/campaignArea';
import { conversationArea } from '@mobile/i18n/es/conversationArea';
import { findersArea } from '@mobile/i18n/es/finders';
import { jobsArea } from '@mobile/i18n/es/jobsArea';
import { manageArea } from '@mobile/i18n/es/manageArea';
import { outreachArea } from '@mobile/i18n/es/outreachArea';
import { placeholdersArea } from '@mobile/i18n/es/placeholders';
import { resumesArea } from '@mobile/i18n/es/resumesArea';
import { jobToolsArea } from '@mobile/i18n/es/jobTools';
import { siteScanArea } from '@mobile/i18n/es/siteScan';
import { systemArea } from '@mobile/i18n/es/systemArea';
import type { Strings } from '@mobile/i18n/types';

/** Spanish strings. */
export const es = {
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
