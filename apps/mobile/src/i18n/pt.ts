import { aboutArea } from '@mobile/i18n/pt/about';
import { accountArea } from '@mobile/i18n/pt/accountArea';
import { base } from '@mobile/i18n/pt/base';
import { campaignArea } from '@mobile/i18n/pt/campaignArea';
import { conversationArea } from '@mobile/i18n/pt/conversationArea';
import { findersArea } from '@mobile/i18n/pt/finders';
import { jobsArea } from '@mobile/i18n/pt/jobsArea';
import { manageArea } from '@mobile/i18n/pt/manageArea';
import { outreachArea } from '@mobile/i18n/pt/outreachArea';
import { placeholdersArea } from '@mobile/i18n/pt/placeholders';
import { resumesArea } from '@mobile/i18n/pt/resumesArea';
import { jobToolsArea } from '@mobile/i18n/pt/jobTools';
import { siteScanArea } from '@mobile/i18n/pt/siteScan';
import { systemArea } from '@mobile/i18n/pt/systemArea';
import type { Strings } from '@mobile/i18n/types';

/** Portuguese strings. */
export const pt = {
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
