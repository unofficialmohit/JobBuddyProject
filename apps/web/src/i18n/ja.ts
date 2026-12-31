import { accountArea } from '@web/i18n/ja/accountArea';
import { base } from '@web/i18n/ja/base';
import { askArea } from '@web/i18n/ja/ask';
import { lookArea } from '@web/i18n/ja/look';
import { siteScanArea } from '@web/i18n/ja/siteScan';
import { contactsArea } from '@web/i18n/ja/contactsArea';
import { conversationArea } from '@web/i18n/ja/conversationArea';
import { directArea } from '@web/i18n/ja/directArea';
import { findersArea } from '@web/i18n/ja/finders';
import { jobsArea } from '@web/i18n/ja/jobsArea';
import { manageArea } from '@web/i18n/ja/manageArea';
import { outreachArea } from '@web/i18n/ja/outreachArea';
import { placeholdersArea } from '@web/i18n/ja/placeholders';
import { setupArea } from '@web/i18n/ja/setupArea';
import { resumesArea } from '@web/i18n/ja/resumesArea';
import { systemArea } from '@web/i18n/ja/systemArea';
import type { Strings } from '@web/i18n/types';

/** Japanese strings. */
export const ja = {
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
