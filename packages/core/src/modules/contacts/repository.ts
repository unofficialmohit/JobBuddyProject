import { and, desc, eq, gt, ilike, lt, or, sql } from 'drizzle-orm';
import { companies, contactLookups, contacts, jobMatches, jobs, type Db } from '@jobbuddy/db';
import type { ContactListQuery, ContactSource, ContactView, DiscoveryStepName } from '@jobbuddy/shared';
import type { FoundEmail } from '@core/modules/contacts/emails';

const view = {
  id: contacts.id,
  companyId: contacts.companyId,
  company: companies.name,
  name: contacts.name,
  role: contacts.role,
  email: contacts.email,
  source: contacts.source,
  confidence: contacts.confidence,
  verified: contacts.verified,
  sourceUrl: contacts.sourceUrl,
  createdAt: contacts.createdAt,
};

type ViewRow = Omit<ContactView, 'createdAt'> & { createdAt: Date };
const toView = (r: ViewRow): ContactView => ({ ...r, createdAt: r.createdAt.toISOString() });

/** Lower array position = better: used to keep the best confidence when the same email is found twice. */
const RANK = sql.raw(`array['high', 'medium', 'low']`);

export function createContactsRepository(db: Db) {
  return {
    /** The job's company and text, only if this user has the job in their list. */
    async jobForUser(userId: string, jobId: string) {
      const [row] = await db
        .select({
          companyId: companies.id,
          company: companies.name,
          domain: companies.domain,
          description: jobs.description,
          url: jobs.url,
        })
        .from(jobMatches)
        .innerJoin(jobs, eq(jobs.id, jobMatches.jobId))
        .innerJoin(companies, eq(companies.id, jobs.companyId))
        .where(and(eq(jobMatches.userId, userId), eq(jobMatches.jobId, jobId)))
        .limit(1);
      return row ?? null;
    },

    async setCompanyDomain(companyId: string, domain: string): Promise<void> {
      await db
        .update(companies)
        .set({ domain })
        .where(and(eq(companies.id, companyId), sql`${companies.domain} is null`));
    },

    /**
     * Saves found emails. An email the user already has keeps its row; the better confidence, a name and a role
     * fill in, and "verified" only ever turns on. Returns how many were new.
     */
    async save(userId: string, companyId: string, source: ContactSource, found: FoundEmail[]): Promise<number> {
      if (!found.length) return 0;
      const unique = [...new Map(found.map(f => [f.email, f])).values()];
      const rows = await db
        .insert(contacts)
        .values(
          unique.map(f => ({
            userId,
            companyId,
            email: f.email,
            name: f.name,
            role: f.role,
            source,
            confidence: f.confidence,
            verified: f.verified,
            sourceUrl: f.sourceUrl,
          })),
        )
        .onConflictDoUpdate({
          target: [contacts.userId, contacts.email],
          set: {
            name: sql`coalesce(${contacts.name}, excluded.name)`,
            role: sql`coalesce(${contacts.role}, excluded.role)`,
            verified: sql`${contacts.verified} or excluded.verified`,
            confidence: sql`case when array_position(${RANK}, excluded.confidence) < array_position(${RANK}, ${contacts.confidence}) then excluded.confidence else ${contacts.confidence} end`,
            updatedAt: new Date(),
          },
        })
        .returning({ inserted: sql<boolean>`(xmax = 0)` });
      return rows.filter(r => r.inserted).length;
    },

    async forCompany(userId: string, companyId: string): Promise<ContactView[]> {
      const rows = await db
        .select(view)
        .from(contacts)
        .innerJoin(companies, eq(companies.id, contacts.companyId))
        .where(and(eq(contacts.userId, userId), eq(contacts.companyId, companyId)));
      return rows.map(toView);
    },

    /** Steps that ran for this user + company after `since`, with how many they found. */
    async recentLookups(userId: string, companyId: string, since: Date): Promise<Map<DiscoveryStepName, number>> {
      const rows = await db
        .select({ step: contactLookups.step, found: contactLookups.found })
        .from(contactLookups)
        .where(
          and(
            eq(contactLookups.userId, userId),
            eq(contactLookups.companyId, companyId),
            gt(contactLookups.checkedAt, since),
          ),
        );
      return new Map(rows.map(r => [r.step, r.found]));
    },

    async recordLookup(userId: string, companyId: string, step: DiscoveryStepName, found: number): Promise<void> {
      await db
        .insert(contactLookups)
        .values({ userId, companyId, step, found })
        .onConflictDoUpdate({
          target: [contactLookups.userId, contactLookups.companyId, contactLookups.step],
          set: { found, checkedAt: new Date() },
        });
    },

    /** Newest first; the id is time-ordered (UUIDv7), so it is the cursor. */
    async list(userId: string, q: ContactListQuery): Promise<{ contacts: ContactView[]; nextCursor: string | null }> {
      const cursor = q.cursor && /^[0-9a-f-]{36}$/i.test(q.cursor) ? q.cursor : null;
      const like = q.q ? `%${q.q.replace(/[\\%_]/g, m => `\\${m}`)}%` : null;
      const rows = await db
        .select(view)
        .from(contacts)
        .innerJoin(companies, eq(companies.id, contacts.companyId))
        .where(
          and(
            eq(contacts.userId, userId),
            q.company ? eq(contacts.companyId, q.company) : undefined,
            like ? or(ilike(contacts.email, like), ilike(contacts.name, like), ilike(companies.name, like)) : undefined,
            cursor ? lt(contacts.id, cursor) : undefined,
          ),
        )
        .orderBy(desc(contacts.id))
        .limit(q.limit + 1);
      const page = rows.slice(0, q.limit).map(toView);
      return { contacts: page, nextCursor: rows.length > q.limit ? page.at(-1)!.id : null };
    },

    async remove(userId: string, id: string): Promise<boolean> {
      const rows = await db
        .delete(contacts)
        .where(and(eq(contacts.userId, userId), eq(contacts.id, id)))
        .returning({ id: contacts.id });
      return rows.length > 0;
    },
  };
}
