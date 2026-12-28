import { aboutArea } from '@mobile/i18n/en/about';
import { accountArea } from '@mobile/i18n/en/accountArea';
import { base } from '@mobile/i18n/en/base';
import { campaignArea } from '@mobile/i18n/en/campaignArea';
import { conversationArea } from '@mobile/i18n/en/conversationArea';
import { findersArea } from '@mobile/i18n/en/finders';
import { jobsArea } from '@mobile/i18n/en/jobsArea';
import { manageArea } from '@mobile/i18n/en/manageArea';
import { outreachArea } from '@mobile/i18n/en/outreachArea';
import { placeholdersArea } from '@mobile/i18n/en/placeholders';
import { resumesArea } from '@mobile/i18n/en/resumesArea';
import { jobToolsArea } from '@mobile/i18n/en/jobTools';
import { siteScanArea } from '@mobile/i18n/en/siteScan';
import { systemArea } from '@mobile/i18n/en/systemArea';

/** English strings. Each screen area keeps its own namespace in i18n/en/. */
export const en = {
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
};
