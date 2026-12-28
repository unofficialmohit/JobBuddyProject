import { accountArea } from '@web/i18n/pt/accountArea';
import { base } from '@web/i18n/pt/base';
import { contactsArea } from '@web/i18n/pt/contactsArea';
import { conversationArea } from '@web/i18n/pt/conversationArea';
import { directArea } from '@web/i18n/pt/directArea';
import { findersArea } from '@web/i18n/pt/finders';
import { jobsArea } from '@web/i18n/pt/jobsArea';
import { manageArea } from '@web/i18n/pt/manageArea';
import { outreachArea } from '@web/i18n/pt/outreachArea';
import { placeholdersArea } from '@web/i18n/pt/placeholders';
import { setupArea } from '@web/i18n/pt/setupArea';
import { resumesArea } from '@web/i18n/pt/resumesArea';
import { systemArea } from '@web/i18n/pt/systemArea';
import type { Strings } from '@web/i18n/types';

/** Portuguese strings. */
export const pt = {
  ...base,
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
