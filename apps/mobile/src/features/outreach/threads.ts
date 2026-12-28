import { tx } from '@mobile/i18n';

export const stepName = (step: number) => (step === 0 ? tx('outbox.firstEmail') : tx('outbox.followUp', { n: step }));
