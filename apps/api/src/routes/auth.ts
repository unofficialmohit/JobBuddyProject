import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Core } from '@jobbuddy/core';
import { loginSchema, refreshSchema, signupSchema } from '@jobbuddy/shared';
import { bodyOf } from '@api/http/middleware';

export function authRoutes(core: Core, opts: { rateLimit: boolean }) {
  const r = Router();

  if (opts.rateLimit) {
    r.use(
      rateLimit({
        windowMs: 15 * 60_000,
        limit: 30,
        standardHeaders: 'draft-8',
        legacyHeaders: false,
        message: { error: { code: 'RATE_LIMITED', message: 'Too many attempts. Try again in a few minutes.' } },
      }),
    );
  }

  r.post('/signup', async (req, res) => {
    res.status(201).json(await core.auth.signup(bodyOf(req, signupSchema)));
  });

  r.post('/login', async (req, res) => {
    res.json(await core.auth.login(bodyOf(req, loginSchema)));
  });

  r.post('/refresh', async (req, res) => {
    res.json({ tokens: await core.auth.refresh(bodyOf(req, refreshSchema).refreshToken) });
  });

  r.post('/logout', async (req, res) => {
    await core.auth.logout(bodyOf(req, refreshSchema).refreshToken);
    res.status(204).end();
  });

  return r;
}
