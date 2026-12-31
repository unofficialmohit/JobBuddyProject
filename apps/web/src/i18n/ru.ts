import { accountArea } from '@web/i18n/ru/accountArea';
import { base } from '@web/i18n/ru/base';
import { askArea } from '@web/i18n/ru/ask';
import { lookArea } from '@web/i18n/ru/look';
import { siteScanArea } from '@web/i18n/ru/siteScan';
import { contactsArea } from '@web/i18n/ru/contactsArea';
import { conversationArea } from '@web/i18n/ru/conversationArea';
import { directArea } from '@web/i18n/ru/directArea';
import { findersArea } from '@web/i18n/ru/finders';
import { jobsArea } from '@web/i18n/ru/jobsArea';
import { manageArea } from '@web/i18n/ru/manageArea';
import { outreachArea } from '@web/i18n/ru/outreachArea';
import { placeholdersArea } from '@web/i18n/ru/placeholders';
import { setupArea } from '@web/i18n/ru/setupArea';
import { resumesArea } from '@web/i18n/ru/resumesArea';
import { systemArea } from '@web/i18n/ru/systemArea';
import type { Strings } from '@web/i18n/types';

/** Russian strings. */
export const ru = {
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
