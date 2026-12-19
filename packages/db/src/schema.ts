import type { SmtpPreset } from '@jobbuddy/shared';
import { sql } from 'drizzle-orm';
import { boolean, index, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

const id = () => uuid().primaryKey().defaultRandom();
const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
const userRef = () =>
  uuid()
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' });

/* ---------- auth ---------- */

export const users = pgTable('users', {
  id: id(),
  email: text().notNull().unique(),
  passwordHash: text().notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: id(),
    userId: userRef(),
    tokenHash: text().notNull().unique(), // sha256 of the token; the token itself is never stored
    familyId: uuid().notNull(), // all rotations of one login share a family (reuse detection)
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    revokedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  t => [index().on(t.userId), index().on(t.familyId)],
);

/* ---------- profile ---------- */

export const profiles = pgTable('profiles', {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  phone: text(),
  links: jsonb().$type<{ linkedin?: string; github?: string; portfolio?: string }>().notNull().default({}),
  designations: text()
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  skills: text()
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  experienceMonths: integer().notNull().default(0),
  cities: text()
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  workModes: text()
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  salaryMin: integer(),
  salaryMax: integer(),
  salaryCurrency: text().notNull().default('INR'),
  salaryPeriod: text().notNull().default('year'),
  jobTypes: text()
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  noticeDays: integer(),
  relocate: boolean().notNull().default(false),
  updatedAt: updatedAt(),
});

export const resumes = pgTable(
  'resumes',
  {
    id: id(),
    userId: userRef(),
    fileName: text().notNull(),
    mimeType: text().notNull().default('application/pdf'),
    sizeBytes: integer().notNull(),
    contentBase64: text().notNull(), // PDF bytes (resumes are small; keeps everything in one DB)
    text: text().notNull().default(''), // extracted text for matching
    publicLink: text(),
    isPrimary: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  t => [index().on(t.userId)],
);

/* ---------- settings ---------- */

export type StoredSmtp = {
  preset: SmtpPreset;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  passEnc: string; // "v1:<iv>:<tag>:<ciphertext>"
  fromName: string;
  replyTo?: string;
  imapHost: string;
  imapPort: number;
};

/** provider → field → encrypted value (user overrides of .env keys) */
export type StoredProviderKeys = Record<string, Record<string, string>>;

export const userSettings = pgTable('user_settings', {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  aiEnabled: boolean(), // null = not decided yet, false = skipped
  aiProvider: text(),
  aiModel: text(),
  aiKeyEnc: text(),
  smtp: jsonb().$type<StoredSmtp>(),
  sendingRules: jsonb().$type<Record<string, unknown>>(),
  providerKeysEnc: jsonb().$type<StoredProviderKeys>().notNull().default({}),
  updatedAt: updatedAt(),
});
