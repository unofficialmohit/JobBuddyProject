import crypto from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { refreshTokens, users, type Db } from '@jobbuddy/db';
import type {
  AuthResponse,
  AuthTokens,
  ChangePasswordInput,
  LoginInput,
  PublicUser,
  SignupInput,
} from '@jobbuddy/shared';
import type { CoreConfig } from '@core/config';
import { AppError, isUniqueViolation } from '@core/errors';
import { hashPassword, verifyPassword } from '@core/security/password';
import { hashRefreshToken, newRefreshToken, signAccessToken, verifyAccessToken } from '@core/security/tokens';

type UserRow = typeof users.$inferSelect;

const toPublicUser = (u: UserRow): PublicUser => ({ id: u.id, email: u.email, createdAt: u.createdAt.toISOString() });

export function createAuthService(db: Db, config: CoreConfig) {
  async function issueTokens(userId: string, familyId: string = crypto.randomUUID()): Promise<AuthTokens> {
    const { token, hash } = newRefreshToken();
    await db.insert(refreshTokens).values({
      userId,
      tokenHash: hash,
      familyId,
      expiresAt: new Date(Date.now() + config.refreshTokenTtlDays * 86_400_000),
    });
    return {
      accessToken: signAccessToken(userId, config.jwtSecret, config.accessTokenTtlSec),
      accessTokenExpiresIn: config.accessTokenTtlSec,
      refreshToken: token,
    };
  }

  async function revokeFamily(familyId: string) {
    await db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));
  }

  return {
    async signup(input: SignupInput): Promise<AuthResponse> {
      const passwordHash = await hashPassword(input.password);
      let user: UserRow | undefined;
      try {
        [user] = await db.insert(users).values({ email: input.email, passwordHash }).returning();
      } catch (err) {
        if (isUniqueViolation(err)) throw new AppError('EMAIL_TAKEN', 'An account with this email already exists.');
        throw err;
      }
      if (!user) throw new AppError('INTERNAL', 'Could not create the account.');
      return { user: toPublicUser(user), tokens: await issueTokens(user.id) };
    },

    async login(input: LoginInput): Promise<AuthResponse> {
      const [user] = await db.select().from(users).where(eq(users.email, input.email)).limit(1);
      const ok = await verifyPassword(input.password, user?.passwordHash);
      if (!user || !ok) throw new AppError('INVALID_CREDENTIALS', 'Email or password is incorrect.');
      return { user: toPublicUser(user), tokens: await issueTokens(user.id) };
    },

    /** Rotates the refresh token. Reusing an old token revokes the whole login (stolen-token protection). */
    async refresh(refreshToken: string): Promise<AuthTokens> {
      const [row] = await db
        .select()
        .from(refreshTokens)
        .where(eq(refreshTokens.tokenHash, hashRefreshToken(refreshToken)))
        .limit(1);
      if (!row) throw new AppError('TOKEN_INVALID', 'Your session has expired. Please log in again.');
      if (row.revokedAt) {
        await revokeFamily(row.familyId);
        throw new AppError('TOKEN_INVALID', 'Your session has expired. Please log in again.');
      }
      if (row.expiresAt.getTime() < Date.now()) {
        throw new AppError('TOKEN_INVALID', 'Your session has expired. Please log in again.');
      }
      await db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.id, row.id));
      return issueTokens(row.userId, row.familyId);
    },

    /**
     * Access tokens carry no session id, so the current login cannot be told apart from the others:
     * every refresh token of the user is revoked and a fresh pair is returned for this device.
     */
    async changePassword(userId: string, input: ChangePasswordInput): Promise<AuthTokens> {
      const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user) throw new AppError('UNAUTHORIZED', 'Account not found. Please log in again.');
      if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
        throw new AppError('VALIDATION', 'Current password is incorrect', 400, [
          { path: 'currentPassword', message: 'Current password is incorrect' },
        ]);
      }
      const passwordHash = await hashPassword(input.newPassword);
      await db.update(users).set({ passwordHash }).where(eq(users.id, userId));
      await db
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));
      return issueTokens(userId);
    },

    async logout(refreshToken: string): Promise<void> {
      const [row] = await db
        .select({ familyId: refreshTokens.familyId })
        .from(refreshTokens)
        .where(eq(refreshTokens.tokenHash, hashRefreshToken(refreshToken)))
        .limit(1);
      if (row) await revokeFamily(row.familyId);
    },

    /** Bearer access token → user id (throws TOKEN_INVALID). */
    authenticate(accessToken: string): string {
      return verifyAccessToken(accessToken, config.jwtSecret);
    },

    async getUser(userId: string): Promise<PublicUser> {
      const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user) throw new AppError('UNAUTHORIZED', 'Account not found. Please log in again.');
      return toPublicUser(user);
    },
  };
}
