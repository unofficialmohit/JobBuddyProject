import { aboutArea } from '@mobile/i18n/ja/about';
import { accountArea } from '@mobile/i18n/ja/accountArea';
import { base } from '@mobile/i18n/ja/base';
import { campaignArea } from '@mobile/i18n/ja/campaignArea';
import { conversationArea } from '@mobile/i18n/ja/conversationArea';
import { findersArea } from '@mobile/i18n/ja/finders';
import { jobsArea } from '@mobile/i18n/ja/jobsArea';
import { manageArea } from '@mobile/i18n/ja/manageArea';
import { outreachArea } from '@mobile/i18n/ja/outreachArea';
import { placeholdersArea } from '@mobile/i18n/ja/placeholders';
import { resumesArea } from '@mobile/i18n/ja/resumesArea';
import { jobToolsArea } from '@mobile/i18n/ja/jobTools';
import { siteScanArea } from '@mobile/i18n/ja/siteScan';
import { systemArea } from '@mobile/i18n/ja/systemArea';
import type { Strings } from '@mobile/i18n/types';

/** Japanese strings. */
export const ja = {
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
