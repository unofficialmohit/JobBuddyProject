import { aboutArea } from '@mobile/i18n/de/about';
import { accountArea } from '@mobile/i18n/de/accountArea';
import { base } from '@mobile/i18n/de/base';
import { campaignArea } from '@mobile/i18n/de/campaignArea';
import { conversationArea } from '@mobile/i18n/de/conversationArea';
import { findersArea } from '@mobile/i18n/de/finders';
import { jobsArea } from '@mobile/i18n/de/jobsArea';
import { manageArea } from '@mobile/i18n/de/manageArea';
import { outreachArea } from '@mobile/i18n/de/outreachArea';
import { placeholdersArea } from '@mobile/i18n/de/placeholders';
import { resumesArea } from '@mobile/i18n/de/resumesArea';
import { jobToolsArea } from '@mobile/i18n/de/jobTools';
import { siteScanArea } from '@mobile/i18n/de/siteScan';
import { systemArea } from '@mobile/i18n/de/systemArea';
import type { Strings } from '@mobile/i18n/types';

/** German strings. */
export const de = {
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
