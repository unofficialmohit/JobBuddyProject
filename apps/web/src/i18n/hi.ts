import { accountArea } from '@web/i18n/hi/accountArea';
import { base } from '@web/i18n/hi/base';
import { askArea } from '@web/i18n/hi/ask';
import { lookArea } from '@web/i18n/hi/look';
import { siteScanArea } from '@web/i18n/hi/siteScan';
import { contactsArea } from '@web/i18n/hi/contactsArea';
import { conversationArea } from '@web/i18n/hi/conversationArea';
import { directArea } from '@web/i18n/hi/directArea';
import { findersArea } from '@web/i18n/hi/finders';
import { jobsArea } from '@web/i18n/hi/jobsArea';
import { manageArea } from '@web/i18n/hi/manageArea';
import { outreachArea } from '@web/i18n/hi/outreachArea';
import { placeholdersArea } from '@web/i18n/hi/placeholders';
import { setupArea } from '@web/i18n/hi/setupArea';
import { resumesArea } from '@web/i18n/hi/resumesArea';
import { systemArea } from '@web/i18n/hi/systemArea';
import type { Strings } from '@web/i18n/types';

/** Hindi strings. */
export const hi = {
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
