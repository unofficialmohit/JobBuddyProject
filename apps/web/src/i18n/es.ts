import { accountArea } from '@web/i18n/es/accountArea';
import { base } from '@web/i18n/es/base';
import { askArea } from '@web/i18n/es/ask';
import { lookArea } from '@web/i18n/es/look';
import { siteScanArea } from '@web/i18n/es/siteScan';
import { contactsArea } from '@web/i18n/es/contactsArea';
import { conversationArea } from '@web/i18n/es/conversationArea';
import { directArea } from '@web/i18n/es/directArea';
import { findersArea } from '@web/i18n/es/finders';
import { jobsArea } from '@web/i18n/es/jobsArea';
import { manageArea } from '@web/i18n/es/manageArea';
import { outreachArea } from '@web/i18n/es/outreachArea';
import { placeholdersArea } from '@web/i18n/es/placeholders';
import { setupArea } from '@web/i18n/es/setupArea';
import { resumesArea } from '@web/i18n/es/resumesArea';
import { systemArea } from '@web/i18n/es/systemArea';
import type { Strings } from '@web/i18n/types';

/** Spanish strings. */
export const es = {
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
