import { accountArea } from '@web/i18n/de/accountArea';
import { base } from '@web/i18n/de/base';
import { contactsArea } from '@web/i18n/de/contactsArea';
import { conversationArea } from '@web/i18n/de/conversationArea';
import { directArea } from '@web/i18n/de/directArea';
import { findersArea } from '@web/i18n/de/finders';
import { jobsArea } from '@web/i18n/de/jobsArea';
import { manageArea } from '@web/i18n/de/manageArea';
import { outreachArea } from '@web/i18n/de/outreachArea';
import { placeholdersArea } from '@web/i18n/de/placeholders';
import { setupArea } from '@web/i18n/de/setupArea';
import { resumesArea } from '@web/i18n/de/resumesArea';
import { systemArea } from '@web/i18n/de/systemArea';
import type { Strings } from '@web/i18n/types';

/** German strings. */
export const de = {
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
