import { aboutArea } from '@mobile/i18n/pa/about';
import { accountArea } from '@mobile/i18n/pa/accountArea';
import { base } from '@mobile/i18n/pa/base';
import { campaignArea } from '@mobile/i18n/pa/campaignArea';
import { conversationArea } from '@mobile/i18n/pa/conversationArea';
import { findersArea } from '@mobile/i18n/pa/finders';
import { jobsArea } from '@mobile/i18n/pa/jobsArea';
import { manageArea } from '@mobile/i18n/pa/manageArea';
import { outreachArea } from '@mobile/i18n/pa/outreachArea';
import { placeholdersArea } from '@mobile/i18n/pa/placeholders';
import { resumesArea } from '@mobile/i18n/pa/resumesArea';
import { jobToolsArea } from '@mobile/i18n/pa/jobTools';
import { siteScanArea } from '@mobile/i18n/pa/siteScan';
import { systemArea } from '@mobile/i18n/pa/systemArea';
import type { Strings } from '@mobile/i18n/types';

/** Punjabi (Gurmukhi) strings. */
export const pa = {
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
