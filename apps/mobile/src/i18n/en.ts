import { base } from '@mobile/i18n/en/base';
import { jobsArea } from '@mobile/i18n/en/jobsArea';
import { manageArea } from '@mobile/i18n/en/manageArea';
import { outreachArea } from '@mobile/i18n/en/outreachArea';

/** English strings. Each screen area keeps its own namespace in i18n/en/. */
export const en = { ...base, ...jobsArea, ...outreachArea, ...manageArea };
