import { eq } from 'drizzle-orm';
import { profiles, type Db } from '@jobbuddy/db';
import type { Profile } from '@jobbuddy/shared';

type ProfileRow = typeof profiles.$inferSelect;

const toProfile = (r: ProfileRow): Profile => ({
  name: r.name,
  phone: r.phone ?? undefined,
  links: r.links,
  designations: r.designations,
  skills: r.skills,
  experienceMonths: r.experienceMonths,
  country: r.country,
  cities: r.cities,
  workModes: r.workModes as Profile['workModes'],
  salaryMin: r.salaryMin,
  salaryMax: r.salaryMax,
  salaryCurrency: r.salaryCurrency,
  salaryPeriod: r.salaryPeriod as Profile['salaryPeriod'],
  jobTypes: r.jobTypes as Profile['jobTypes'],
  noticeDays: r.noticeDays,
  relocate: r.relocate,
});

export function createProfileService(db: Db) {
  return {
    async get(userId: string): Promise<Profile | null> {
      const [row] = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
      return row ? toProfile(row) : null;
    },

    /** Input must already be validated with profileSchema. */
    async save(userId: string, profile: Profile): Promise<Profile> {
      const values = { ...profile, phone: profile.phone ?? null };
      const [row] = await db
        .insert(profiles)
        .values({ userId, ...values })
        .onConflictDoUpdate({ target: profiles.userId, set: values })
        .returning();
      return toProfile(row!);
    },
  };
}
