import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AppError, type Core } from '@jobbuddy/core';
import {
  aiSettingsSchema,
  aiModelsQuerySchema,
  aiTestSchema,
  changePasswordSchema,
  jobListSettingsSchema,
  profileSchema,
  type Profile,
  providerKeysSchema,
  sendingRulesSchema,
  smtpSettingsSchema,
} from '@jobbuddy/shared';
import { bodyOf, requireAuth, userIdOf } from '@api/http/middleware';

/** Everything that belongs to the logged-in user: /me, /profile, /settings/* */
/** The profile fields that decide which jobs are fetched (not name, phone or links). */
const searchOf = (p: Profile) =>
  JSON.stringify([
    p.designations,
    p.skills,
    p.experienceMonths,
    p.country,
    p.cities,
    p.workModes,
    p.salaryMin,
    p.salaryMax,
    p.salaryCurrency,
  ]);

export function accountRoutes(
  core: Core,
  log: (msg: string, err?: unknown) => void = () => {},
  opts: { rateLimit?: boolean } = {},
) {
  const r = Router();
  r.use(requireAuth(core));

  r.get('/me', async (req, res) => {
    const userId = userIdOf(req);
    const [user, onboarding] = await Promise.all([core.auth.getUser(userId), core.settings.onboarding(userId)]);
    res.json({ user, onboarding });
  });

  r.post(
    '/account/password',
    ...(opts.rateLimit
      ? [
          rateLimit({
            windowMs: 15 * 60_000,
            limit: 10,
            standardHeaders: 'draft-8',
            legacyHeaders: false,
            message: { error: { code: 'RATE_LIMITED', message: 'Too many attempts. Try again in a few minutes.' } },
          }),
        ]
      : []),
    async (req, res) => {
      const tokens = await core.auth.changePassword(userIdOf(req), bodyOf(req, changePasswordSchema));
      res.json({ tokens });
    },
  );

  r.get('/profile', async (req, res) => {
    res.json({ profile: await core.profile.get(userIdOf(req)) });
  });

  r.put('/profile', async (req, res) => {
    const userId = userIdOf(req);
    const before = await core.profile.get(userId);
    const profile = await core.profile.save(userId, bodyOf(req, profileSchema));
    // scores depend on the profile: rescore in the background, the response doesn't wait for it
    core.jobs.rescore(userId).catch((err: unknown) => log('rescore after profile change failed', err));
    // what to search for changed: fetch jobs again (in the background; skipped if one is already running)
    if (before && searchOf(before) !== searchOf(profile)) {
      core.jobs.refresh(userId).catch((err: unknown) => {
        if (!(err instanceof AppError && err.code === 'BUSY')) log('refresh after profile change failed', err);
      });
    }
    res.json({ profile });
  });

  r.get('/settings', async (req, res) => {
    res.json({ settings: await core.settings.get(userIdOf(req)) });
  });

  r.put('/settings/ai', async (req, res) => {
    await core.settings.saveAi(userIdOf(req), bodyOf(req, aiSettingsSchema));
    res.json({ settings: await core.settings.get(userIdOf(req)) });
  });

  r.post('/settings/ai/models', async (req, res) => {
    const { provider, apiKey } = bodyOf(req, aiModelsQuerySchema);
    res.json(await core.listAiModels(userIdOf(req), provider, apiKey));
  });

  r.post('/settings/ai/test', async (req, res) => {
    res.json({ ok: true, ...(await core.testAi(userIdOf(req), bodyOf(req, aiTestSchema))) });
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

  r.put('/settings/jobs', async (req, res) => {
    await core.settings.saveJobList(userIdOf(req), bodyOf(req, jobListSettingsSchema));
    res.json({ settings: await core.settings.get(userIdOf(req)) });
  });

  r.put('/settings/providers', async (req, res) => {
    await core.settings.saveProviderKeys(userIdOf(req), bodyOf(req, providerKeysSchema));
    res.json({ settings: await core.settings.get(userIdOf(req)) });
  });

  return r;
}
