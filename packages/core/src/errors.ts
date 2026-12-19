import type { ErrorCode } from '@jobbuddy/shared';

const DEFAULT_STATUS: Record<ErrorCode, number> = {
  VALIDATION: 400,
  UNAUTHORIZED: 401,
  INVALID_CREDENTIALS: 401,
  TOKEN_INVALID: 401,
  EMAIL_TAKEN: 409,
  NOT_FOUND: 404,
  RATE_LIMITED: 429,
  SECRET_UNREADABLE: 422,
  SMTP_FAILED: 422,
  PROFILE_REQUIRED: 409,
  BUSY: 409,
  IMPORT_FAILED: 422,
  AI_FAILED: 502,
  SETUP_REQUIRED: 409,
  LOGS_DISABLED: 403,
  INTERNAL: 500,
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: ErrorCode, message: string, status?: number, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status ?? DEFAULT_STATUS[code];
    this.details = details;
  }
}

/** True for a Postgres unique-constraint violation (drizzle wraps driver errors in `cause`). */
export function isUniqueViolation(err: unknown): boolean {
  for (let e: unknown = err, depth = 0; e && depth < 5; depth++) {
    if (typeof e === 'object' && 'code' in e && (e as { code?: string }).code === '23505') return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
}
