import { aboutArea } from '@mobile/i18n/zh/about';
import { accountArea } from '@mobile/i18n/zh/accountArea';
import { base } from '@mobile/i18n/zh/base';
import { campaignArea } from '@mobile/i18n/zh/campaignArea';
import { conversationArea } from '@mobile/i18n/zh/conversationArea';
import { findersArea } from '@mobile/i18n/zh/finders';
import { jobsArea } from '@mobile/i18n/zh/jobsArea';
import { manageArea } from '@mobile/i18n/zh/manageArea';
import { outreachArea } from '@mobile/i18n/zh/outreachArea';
import { placeholdersArea } from '@mobile/i18n/zh/placeholders';
import { resumesArea } from '@mobile/i18n/zh/resumesArea';
import { jobToolsArea } from '@mobile/i18n/zh/jobTools';
import { siteScanArea } from '@mobile/i18n/zh/siteScan';
import { systemArea } from '@mobile/i18n/zh/systemArea';
import type { Strings } from '@mobile/i18n/types';

/** Simplified Chinese strings. */
export const zh = {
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
