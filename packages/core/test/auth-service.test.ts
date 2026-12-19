import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { refreshTokens, users } from '@jobbuddy/db';
import { signAccessToken } from '@core/security/tokens';
import { servicesOn } from '@core-test/helpers';

let s: Awaited<ReturnType<typeof servicesOn>>;
beforeAll(async () => {
  s = await servicesOn();
});
afterAll(() => s.handle.close());

const input = (name: string, password = 'longpassword1') => ({ email: `${name}@example.com`, password });

describe('auth service', () => {
  it('stores a bcrypt hash, never the password', async () => {
    const res = await s.auth.signup(input('hash'));
    const [row] = await s.handle.db.select().from(users).where(eq(users.id, res.user.id));
    expect(row!.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(row!.passwordHash).not.toContain('longpassword1');
    expect(Object.keys(res.user).sort()).toEqual(['createdAt', 'email', 'id']);
  });

  it('refuses a second signup with the same email', async () => {
    await s.auth.signup(input('twice'));
    await expect(s.auth.signup(input('twice', 'otherpassword9'))).rejects.toMatchObject({ code: 'EMAIL_TAKEN' });
  });

  it('issues access tokens that authenticate, and rejects other secrets and wrong token types', async () => {
    const res = await s.auth.signup(input('token'));
    expect(s.auth.authenticate(res.tokens.accessToken)).toBe(res.user.id);
    expect(res.tokens.accessTokenExpiresIn).toBe(900);
    expect(() => s.auth.authenticate(signAccessToken(res.user.id, 'another-secret', 60))).toThrow(/expired/);
    expect(() => s.auth.authenticate(res.tokens.refreshToken)).toThrow();
    expect(() => s.auth.authenticate('garbage')).toThrow();
  });

  it('rejects a wrong password and an unknown email the same way', async () => {
    await s.auth.signup(input('login'));
    await expect(s.auth.login(input('login', 'wrong-password'))).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    await expect(s.auth.login(input('ghost'))).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect((await s.auth.login(input('login'))).user.email).toBe('login@example.com');
  });

  it('rotates refresh tokens, rejects expired ones and revokes the family on reuse', async () => {
    const res = await s.auth.signup(input('refresh'));
    const next = await s.auth.refresh(res.tokens.refreshToken);
    await expect(s.auth.refresh(res.tokens.refreshToken)).rejects.toMatchObject({ code: 'TOKEN_INVALID' });
    await expect(s.auth.refresh(next.refreshToken)).rejects.toMatchObject({ code: 'TOKEN_INVALID' });
    await expect(s.auth.refresh('unknown')).rejects.toMatchObject({ code: 'TOKEN_INVALID' });

    const fresh = await s.auth.login(input('refresh'));
    await s.handle.db
      .update(refreshTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(refreshTokens.userId, fresh.user.id));
    await expect(s.auth.refresh(fresh.tokens.refreshToken)).rejects.toMatchObject({ code: 'TOKEN_INVALID' });
  });

  it('logout revokes the whole login and ignores unknown tokens', async () => {
    const res = await s.auth.signup(input('logout'));
    const next = await s.auth.refresh(res.tokens.refreshToken);
    await s.auth.logout(next.refreshToken);
    await expect(s.auth.refresh(next.refreshToken)).rejects.toMatchObject({ code: 'TOKEN_INVALID' });
    await expect(s.auth.logout('never-issued')).resolves.toBeUndefined();
  });

  it('changePassword checks the current password, revokes every session and returns a fresh pair', async () => {
    const res = await s.auth.signup(input('change'));
    const other = await s.auth.login(input('change'));
    const uid = res.user.id;

    await expect(
      s.auth.changePassword(uid, { currentPassword: 'nope-nope-nope', newPassword: 'brand-new-password' }),
    ).rejects.toMatchObject({ code: 'VALIDATION', details: [{ path: 'currentPassword' }] });

    const tokens = await s.auth.changePassword(uid, {
      currentPassword: 'longpassword1',
      newPassword: 'brand-new-password',
    });
    await expect(s.auth.refresh(res.tokens.refreshToken)).rejects.toMatchObject({ code: 'TOKEN_INVALID' });
    await expect(s.auth.refresh(other.tokens.refreshToken)).rejects.toMatchObject({ code: 'TOKEN_INVALID' });
    await expect(s.auth.refresh(tokens.refreshToken)).resolves.toBeDefined();
    await expect(s.auth.login(input('change'))).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    await expect(s.auth.login(input('change', 'brand-new-password'))).resolves.toBeDefined();
  });

  it('answers UNAUTHORIZED for an account that no longer exists', async () => {
    const missing = '00000000-0000-4000-8000-000000000000';
    await expect(s.auth.getUser(missing)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(
      s.auth.changePassword(missing, { currentPassword: 'x', newPassword: 'y-long-enough-1' }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });
});
