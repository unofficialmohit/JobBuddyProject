import { accountArea } from '@web/i18n/zh/accountArea';
import { base } from '@web/i18n/zh/base';
import { askArea } from '@web/i18n/zh/ask';
import { lookArea } from '@web/i18n/zh/look';
import { siteScanArea } from '@web/i18n/zh/siteScan';
import { contactsArea } from '@web/i18n/zh/contactsArea';
import { conversationArea } from '@web/i18n/zh/conversationArea';
import { directArea } from '@web/i18n/zh/directArea';
import { findersArea } from '@web/i18n/zh/finders';
import { jobsArea } from '@web/i18n/zh/jobsArea';
import { manageArea } from '@web/i18n/zh/manageArea';
import { outreachArea } from '@web/i18n/zh/outreachArea';
import { placeholdersArea } from '@web/i18n/zh/placeholders';
import { setupArea } from '@web/i18n/zh/setupArea';
import { resumesArea } from '@web/i18n/zh/resumesArea';
import { systemArea } from '@web/i18n/zh/systemArea';
import type { Strings } from '@web/i18n/types';

/** Simplified Chinese strings. */
export const zh = {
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
