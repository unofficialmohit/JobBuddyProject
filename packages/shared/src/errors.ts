/** Stable error codes shared by API, web and app (UI maps them to messages). */
export const ERROR_CODES = {
  VALIDATION: 'VALIDATION',
  UNAUTHORIZED: 'UNAUTHORIZED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  TOKEN_INVALID: 'TOKEN_INVALID',
  NOT_FOUND: 'NOT_FOUND',
  RATE_LIMITED: 'RATE_LIMITED',
  SECRET_UNREADABLE: 'SECRET_UNREADABLE',
  SMTP_FAILED: 'SMTP_FAILED',
  PROFILE_REQUIRED: 'PROFILE_REQUIRED',
  BUSY: 'BUSY',
  IMPORT_FAILED: 'IMPORT_FAILED',
  AI_FAILED: 'AI_FAILED',
  SETUP_REQUIRED: 'SETUP_REQUIRED',
  LOGS_DISABLED: 'LOGS_DISABLED',
  INTERNAL: 'INTERNAL',
} as const;
export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export type ApiErrorBody = {
  error: { code: ErrorCode; message: string; details?: unknown };
};
