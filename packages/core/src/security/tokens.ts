import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { AppError } from '@core/errors';

export function signAccessToken(userId: string, secret: string, ttlSec: number): string {
  return jwt.sign({ typ: 'access' }, secret, { subject: userId, expiresIn: ttlSec, algorithm: 'HS256' });
}

/** Returns the user id, or throws TOKEN_INVALID. */
export function verifyAccessToken(token: string, secret: string): string {
  try {
    const payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
    if (typeof payload === 'object' && payload.typ === 'access' && typeof payload.sub === 'string') return payload.sub;
  } catch {
    // fall through
  }
  throw new AppError('TOKEN_INVALID', 'Your session has expired. Please log in again.');
}

/** Opaque refresh token (only its sha256 is stored). */
export function newRefreshToken(): { token: string; hash: string } {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, hash: hashRefreshToken(token) };
}

export const hashRefreshToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');
