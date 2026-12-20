import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { createDb, resumes, runMigrations } from '@jobbuddy/db';

const MIGRATIONS = path.resolve(__dirname, '../../db/migrations');

describe('resumes_per_campaign migration', () => {
  it('keeps the existing single resume as the default and names it after its file', async () => {
    // a copy of the migrations up to (not including) 0012, to build the old database first
    const old = fs.mkdtempSync(path.join(os.tmpdir(), 'jb-migrations-'));
    fs.cpSync(MIGRATIONS, old, { recursive: true });
    const journalPath = path.join(old, 'meta/_journal.json');
    const journal = JSON.parse(fs.readFileSync(journalPath, 'utf8')) as { entries: { tag: string }[] };
    const cut = journal.entries.findIndex(e => e.tag === '0012_resumes_per_campaign');
    journal.entries = journal.entries.slice(0, cut);
    fs.writeFileSync(journalPath, JSON.stringify(journal));

    const handle = createDb('pglite:memory');
    try {
      await runMigrations(handle, old);
      await handle.db.execute(
        sql`insert into users (id, email, password_hash) values ('11111111-1111-4111-8111-111111111111', 'a@example.com', 'x')`,
      );
      await handle.db.execute(
        sql`insert into resumes (user_id, file_name, size_bytes, content_base64) values ('11111111-1111-4111-8111-111111111111', 'Asha CV.pdf', 5, 'JVBERi0=')`,
      );

      await runMigrations(handle); // the real folder: applies 0012 (and later ones) on top
      const rows = await handle.db
        .select({ name: resumes.name, fileName: resumes.fileName, isPrimary: resumes.isPrimary })
        .from(resumes);
      expect(rows).toEqual([{ name: 'Asha CV', fileName: 'Asha CV.pdf', isPrimary: true }]);

      // only one default per user
      await handle.db.execute(
        sql`insert into resumes (user_id, file_name, size_bytes, content_base64) values ('11111111-1111-4111-8111-111111111111', 'b.pdf', 5, 'JVBERi0=')`,
      );
      const dup = handle.db.execute(sql`update resumes set is_primary = true where file_name = 'b.pdf'`);
      await expect(dup).rejects.toThrow(); // a second default is refused
    } finally {
      await handle.close();
      fs.rmSync(old, { recursive: true, force: true });
    }
  });
});
