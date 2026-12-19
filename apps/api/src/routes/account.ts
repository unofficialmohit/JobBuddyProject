import { Router } from 'express';
import type { Core } from '@jobbuddy/core';
import {
  aiSettingsSchema,
  profileSchema,
  providerKeysSchema,
  sendingRulesSchema,
  smtpSettingsSchema,
} from '@jobbuddy/shared';
import { bodyOf, requireAuth, userIdOf } from '@api/http/middleware';

/** Everything that belongs to the logged-in user: /me, /profile, /settings/* */
export function accountRoutes(core: Core) {
  const r = Router();
  r.use(requireAuth(core));

  r.get('/me', async (req, res) => {
    const userId = userIdOf(req);
    const [user, onboarding] = await Promise.all([core.auth.getUser(userId), core.settings.onboarding(userId)]);
    res.json({ user, onboarding });
  });

  r.get('/profile', async (req, res) => {
    res.json({ profile: await core.profile.get(userIdOf(req)) });
  });

  r.put('/profile', async (req, res) => {
    res.json({ profile: await core.profile.save(userIdOf(req), bodyOf(req, profileSchema)) });
  });

  r.get('/settings', async (req, res) => {
    res.json({ settings: await core.settings.get(userIdOf(req)) });
  });

  r.put('/settings/ai', async (req, res) => {
    await core.settings.saveAi(userIdOf(req), bodyOf(req, aiSettingsSchema));
    res.json({ settings: await core.settings.get(userIdOf(req)) });
  });

  r.put('/settings/smtp', async (req, res) => {
    await core.settings.saveSmtp(userIdOf(req), bodyOf(req, smtpSettingsSchema));
    res.json({ settings: await core.settings.get(userIdOf(req)) });
  });

  r.post('/settings/smtp/test', async (req, res) => {
    await core.testSmtp(userIdOf(req));
    res.json({ ok: true });
  });

  r.put('/settings/sending', async (req, res) => {
    await core.settings.saveSending(userIdOf(req), bodyOf(req, sendingRulesSchema));
    res.json({ settings: await core.settings.get(userIdOf(req)) });
  });

  r.put('/settings/providers', async (req, res) => {
    await core.settings.saveProviderKeys(userIdOf(req), bodyOf(req, providerKeysSchema));
    res.json({ settings: await core.settings.get(userIdOf(req)) });
  });

  return r;
}
