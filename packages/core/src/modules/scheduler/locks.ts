import { and, eq, gt, lt, or, sql } from 'drizzle-orm';
import { schedulerLocks, type Db } from '@jobbuddy/db';

/**
 * Lease locks in the database, so background work runs in one place only when the laptop, a hosted server and the
 * phone share one database. A lock is taken when free or expired; its holder can renew it.
 */
export function createLocks(db: Db) {
  return {
    async claim(name: string, holder: string, ttlMs: number): Promise<boolean> {
      const rows = await db
        .insert(schedulerLocks)
        .values({ name, holder, expiresAt: new Date(Date.now() + ttlMs) })
        .onConflictDoUpdate({
          target: schedulerLocks.name,
          set: { holder, expiresAt: new Date(Date.now() + ttlMs) },
          setWhere: or(lt(schedulerLocks.expiresAt, sql`now()`), eq(schedulerLocks.holder, holder)),
        })
        .returning({ holder: schedulerLocks.holder });
      return rows.length > 0;
    },

    /** Whether anyone holds it now. */
    async held(name: string): Promise<boolean> {
      const rows = await db
        .select({ name: schedulerLocks.name })
        .from(schedulerLocks)
        .where(and(eq(schedulerLocks.name, name), gt(schedulerLocks.expiresAt, sql`now()`)));
      return rows.length > 0;
    },

    async release(name: string, holder: string): Promise<void> {
      await db.delete(schedulerLocks).where(and(eq(schedulerLocks.name, name), eq(schedulerLocks.holder, holder)));
    },
  };
}

export type Locks = ReturnType<typeof createLocks>;
