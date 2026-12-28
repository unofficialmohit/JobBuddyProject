import { aboutArea } from '@mobile/i18n/ru/about';
import { accountArea } from '@mobile/i18n/ru/accountArea';
import { base } from '@mobile/i18n/ru/base';
import { campaignArea } from '@mobile/i18n/ru/campaignArea';
import { conversationArea } from '@mobile/i18n/ru/conversationArea';
import { findersArea } from '@mobile/i18n/ru/finders';
import { jobsArea } from '@mobile/i18n/ru/jobsArea';
import { manageArea } from '@mobile/i18n/ru/manageArea';
import { outreachArea } from '@mobile/i18n/ru/outreachArea';
import { placeholdersArea } from '@mobile/i18n/ru/placeholders';
import { resumesArea } from '@mobile/i18n/ru/resumesArea';
import { jobToolsArea } from '@mobile/i18n/ru/jobTools';
import { siteScanArea } from '@mobile/i18n/ru/siteScan';
import { systemArea } from '@mobile/i18n/ru/systemArea';
import type { Strings } from '@mobile/i18n/types';

/** Russian strings. */
export const ru = {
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
