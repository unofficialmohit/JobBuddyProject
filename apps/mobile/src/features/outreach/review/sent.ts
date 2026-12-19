import type { EmailStatus } from '@jobbuddy/shared';

export const SENT_STATUSES: EmailStatus[] = ['queued', 'sending', 'sent', 'replied', 'bounced', 'failed', 'cancelled'];
