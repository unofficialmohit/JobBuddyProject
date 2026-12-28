import { aboutArea } from '@mobile/i18n/hi/about';
import { accountArea } from '@mobile/i18n/hi/accountArea';
import { base } from '@mobile/i18n/hi/base';
import { campaignArea } from '@mobile/i18n/hi/campaignArea';
import { conversationArea } from '@mobile/i18n/hi/conversationArea';
import { findersArea } from '@mobile/i18n/hi/finders';
import { jobsArea } from '@mobile/i18n/hi/jobsArea';
import { manageArea } from '@mobile/i18n/hi/manageArea';
import { outreachArea } from '@mobile/i18n/hi/outreachArea';
import { placeholdersArea } from '@mobile/i18n/hi/placeholders';
import { resumesArea } from '@mobile/i18n/hi/resumesArea';
import { jobToolsArea } from '@mobile/i18n/hi/jobTools';
import { siteScanArea } from '@mobile/i18n/hi/siteScan';
import { systemArea } from '@mobile/i18n/hi/systemArea';
import type { Strings } from '@mobile/i18n/types';

/** Hindi strings. */
export const hi = {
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
