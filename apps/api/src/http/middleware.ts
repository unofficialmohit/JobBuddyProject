import type { ErrorRequestHandler, NextFunction, Request, RequestHandler, Response } from 'express';
import { AppError, type Core } from '@jobbuddy/core';
import type { ApiErrorBody } from '@jobbuddy/shared';
import { z } from 'zod';

declare module 'express-serve-static-core' {
  interface Request {
    userId?: string;
  }
}

/** Minimal security headers (this server also runs inside the phone app, so no extra package for four headers). */
export const securityHeaders: RequestHandler = (_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  res.removeHeader('X-Powered-By');
  next();
};

/** Requires `Authorization: Bearer <access token>` and sets req.userId. */
export const requireAuth =
  (core: Core): RequestHandler =>
  (req, _res, next) => {
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) return next(new AppError('UNAUTHORIZED', 'Please log in.'));
    req.userId = core.auth.authenticate(token);
    next();
  };

/**
 * Parses req.body with a zod schema shared with web/app and returns it typed.
 * A ZodError becomes a 400 VALIDATION response in errorHandler.
 */
export const bodyOf = <S extends z.ZodType>(req: Request, schema: S): z.output<S> => schema.parse(req.body ?? {});

/** A uuid route parameter; anything else is a 404 for `what`. */
export const idParam = (req: Request, what: string, name = 'id'): string => {
  const parsed = z.uuid().safeParse(req.params[name]);
  if (!parsed.success) throw new AppError('NOT_FOUND', `${what} not found`);
  return parsed.data;
};

export const userIdOf = (req: Request): string => {
  if (!req.userId) throw new AppError('UNAUTHORIZED', 'Please log in.');
  return req.userId;
};

export const notFound: RequestHandler = (_req, _res, next) => next(new AppError('NOT_FOUND', 'Route not found.'));

export const errorHandler =
  (log: (msg: string, err: unknown) => void): ErrorRequestHandler =>
  (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    let body: ApiErrorBody;
    let status: number;
    if (err instanceof z.ZodError) {
      status = 400;
      body = {
        error: {
          code: 'VALIDATION',
          message: err.issues[0]?.message ?? 'Invalid input.',
          details: err.issues.map(i => ({ path: i.path.join('.'), message: i.message })),
        },
      };
    } else if (err instanceof AppError) {
      status = err.status;
      body = { error: { code: err.code, message: err.message, details: err.details } };
    } else if (isJsonParseError(err)) {
      status = 400;
      body = { error: { code: 'VALIDATION', message: 'Request body is not valid JSON.' } };
    } else {
      log('unhandled error', err);
      status = 500;
      body = { error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } };
    }
    res.status(status).json(body);
  };

/** body-parser marks malformed JSON bodies with type 'entity.parse.failed'. */
const isJsonParseError = (err: unknown): boolean =>
  typeof err === 'object' && err !== null && 'type' in err && err.type === 'entity.parse.failed';
