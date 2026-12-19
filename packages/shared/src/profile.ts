import { z } from 'zod';
import { JOB_TYPES, SALARY_PERIODS, WORK_MODES } from '@shared/enums';

const chips = (max: number) =>
  z
    .array(z.string().trim().min(1).max(80))
    .max(max)
    .transform(list => [...new Set(list)]);

const optionalUrl = z
  .url()
  .max(300)
  .optional()
  .or(z.literal('').transform(() => undefined));

export const profileSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter your name').max(120),
    phone: z.string().trim().max(30).optional(),
    links: z
      .object({
        linkedin: optionalUrl,
        github: optionalUrl,
        portfolio: optionalUrl,
      })
      .default({}),
    designations: chips(15).refine(l => l.length > 0, 'Add at least one designation'),
    skills: chips(60).refine(l => l.length > 0, 'Add at least one skill'),
    experienceMonths: z.number().int().min(0).max(600),
    /** ISO 3166-1 alpha-2, used by job APIs that search per country (Adzuna, Careerjet) */
    country: z
      .string()
      .trim()
      .regex(/^[a-zA-Z]{2}$/, 'Use a 2-letter country code, e.g. IN')
      .transform(c => c.toLowerCase())
      .default('in'),
    cities: chips(20).default([]),
    workModes: z.array(z.enum(WORK_MODES)).min(1, 'Pick at least one work mode'),
    salaryMin: z.number().int().min(0).nullable().default(null),
    salaryMax: z.number().int().min(0).nullable().default(null),
    salaryCurrency: z.string().length(3).toUpperCase().default('INR'),
    salaryPeriod: z.enum(SALARY_PERIODS).default('year'),
    jobTypes: z.array(z.enum(JOB_TYPES)).min(1).default(['full_time']),
    noticeDays: z.number().int().min(0).max(365).nullable().default(null),
    relocate: z.boolean().default(false),
  })
  .refine(p => p.salaryMin == null || p.salaryMax == null || p.salaryMin <= p.salaryMax, {
    message: 'Minimum salary must be less than maximum',
    path: ['salaryMax'],
  });

export type ProfileInput = z.input<typeof profileSchema>;
export type Profile = z.output<typeof profileSchema>;
