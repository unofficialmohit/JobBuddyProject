import { defineConfig } from 'drizzle-kit';

// Only used to GENERATE SQL migrations from src/schema.ts (no DB connection needed).
// Applying them: `yarn db:migrate` (dev, PGlite) / `yarn db:migrate:prod` (Supabase).
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema.ts',
  out: './migrations',
  casing: 'snake_case',
});
