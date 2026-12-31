import { accountArea } from '@web/i18n/fr/accountArea';
import { base } from '@web/i18n/fr/base';
import { askArea } from '@web/i18n/fr/ask';
import { lookArea } from '@web/i18n/fr/look';
import { siteScanArea } from '@web/i18n/fr/siteScan';
import { contactsArea } from '@web/i18n/fr/contactsArea';
import { conversationArea } from '@web/i18n/fr/conversationArea';
import { directArea } from '@web/i18n/fr/directArea';
import { findersArea } from '@web/i18n/fr/finders';
import { jobsArea } from '@web/i18n/fr/jobsArea';
import { manageArea } from '@web/i18n/fr/manageArea';
import { outreachArea } from '@web/i18n/fr/outreachArea';
import { placeholdersArea } from '@web/i18n/fr/placeholders';
import { setupArea } from '@web/i18n/fr/setupArea';
import { resumesArea } from '@web/i18n/fr/resumesArea';
import { systemArea } from '@web/i18n/fr/systemArea';
import type { Strings } from '@web/i18n/types';

/** French strings. */
export const fr = {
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
