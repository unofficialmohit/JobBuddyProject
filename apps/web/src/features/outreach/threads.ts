import { tx } from '@web/i18n';

export const stepName = (step: number) =>
  step === 0 ? tx('outreach.firstEmail') : tx('outreach.followUpN', { n: step });
