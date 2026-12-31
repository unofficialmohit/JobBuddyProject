import { accountArea } from '@web/i18n/en/accountArea';
import { base } from '@web/i18n/en/base';
import { askArea } from '@web/i18n/en/ask';
import { lookArea } from '@web/i18n/en/look';
import { siteScanArea } from '@web/i18n/en/siteScan';
import { contactsArea } from '@web/i18n/en/contactsArea';
import { conversationArea } from '@web/i18n/en/conversationArea';
import { directArea } from '@web/i18n/en/directArea';
import { findersArea } from '@web/i18n/en/finders';
import { jobsArea } from '@web/i18n/en/jobsArea';
import { manageArea } from '@web/i18n/en/manageArea';
import { outreachArea } from '@web/i18n/en/outreachArea';
import { placeholdersArea } from '@web/i18n/en/placeholders';
import { setupArea } from '@web/i18n/en/setupArea';
import { resumesArea } from '@web/i18n/en/resumesArea';
import { systemArea } from '@web/i18n/en/systemArea';

/** English strings. Each screen area keeps its own namespace in i18n/en/. */
export const en = {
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
};
