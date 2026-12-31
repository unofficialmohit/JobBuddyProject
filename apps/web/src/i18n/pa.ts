import { accountArea } from '@web/i18n/pa/accountArea';
import { base } from '@web/i18n/pa/base';
import { askArea } from '@web/i18n/pa/ask';
import { lookArea } from '@web/i18n/pa/look';
import { siteScanArea } from '@web/i18n/pa/siteScan';
import { contactsArea } from '@web/i18n/pa/contactsArea';
import { conversationArea } from '@web/i18n/pa/conversationArea';
import { directArea } from '@web/i18n/pa/directArea';
import { findersArea } from '@web/i18n/pa/finders';
import { jobsArea } from '@web/i18n/pa/jobsArea';
import { manageArea } from '@web/i18n/pa/manageArea';
import { outreachArea } from '@web/i18n/pa/outreachArea';
import { placeholdersArea } from '@web/i18n/pa/placeholders';
import { setupArea } from '@web/i18n/pa/setupArea';
import { resumesArea } from '@web/i18n/pa/resumesArea';
import { systemArea } from '@web/i18n/pa/systemArea';
import type { Strings } from '@web/i18n/types';

/** Punjabi (Gurmukhi) strings. */
export const pa = {
  ...base,
  ...askArea,
  ...lookArea,
  ...siteScanArea,
  ...jobsArea,
  ...contactsArea,
  ...outreachArea,
  ...manageArea,
  ...systemArea,
  ...accountArea,
  ...placeholdersArea,
  ...findersArea,
  ...resumesArea,
  ...setupArea,
  ...directArea,
  ...conversationArea,
} satisfies Strings;
