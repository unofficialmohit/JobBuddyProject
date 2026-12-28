import { and, desc, eq } from 'drizzle-orm';
import { blockedCompanies, companies, type Db } from '@jobbuddy/db';
import type { BlockedCompany } from '@jobbuddy/shared';
import { AppError } from '@core/errors';
import type { OutreachService } from '@core/modules/outreach/service';

type Deps = { outreach: Pick<OutreachService, 'cancelForCompany'> };

/** Companies whose jobs the user does not want to see. Their jobs stay stored, so unblocking brings them back. */
export function createCompaniesService(db: Db, deps: Deps) {
  async function blocked(userId: string): Promise<BlockedCompany[]> {
    const rows = await db
      .select({ id: companies.id, name: companies.name, at: blockedCompanies.createdAt })
      .from(blockedCompanies)
      .innerJoin(companies, eq(companies.id, blockedCompanies.companyId))
      .where(eq(blockedCompanies.userId, userId))
      .orderBy(desc(blockedCompanies.createdAt));
    return rows.map(r => ({ id: r.id, name: r.name, blockedAt: r.at.toISOString() }));
  }

  return {
    blocked,

    /** Blocks a company. Emails waiting to go to it are cancelled only when asked: they may be under way on purpose. */
    async block(
      userId: string,
      companyId: string,
      opts: { cancelEmails: boolean },
    ): Promise<{ blocked: BlockedCompany[]; cancelled: number }> {
      const [company] = await db.select({ id: companies.id }).from(companies).where(eq(companies.id, companyId));
      if (!company) throw new AppError('NOT_FOUND', 'Company not found');
      await db.insert(blockedCompanies).values({ userId, companyId }).onConflictDoNothing();
      const cancelled = opts.cancelEmails ? await deps.outreach.cancelForCompany(userId, companyId) : 0;
      return { blocked: await blocked(userId), cancelled };
    },

    async unblock(userId: string, companyId: string): Promise<BlockedCompany[]> {
      await db
        .delete(blockedCompanies)
        .where(and(eq(blockedCompanies.userId, userId), eq(blockedCompanies.companyId, companyId)));
      return blocked(userId);
    },
  };
}
