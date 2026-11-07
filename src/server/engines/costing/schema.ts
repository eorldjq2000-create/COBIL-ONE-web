import { z } from 'zod';

export const FORMULA_VERSION = 'pgr5-costing-v1';
export const monthSchema = z.string().regex(/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/);
export const runSchema = z.object({ month: monthSchema }).strict();
export const listSchema = z.object({ month: monthSchema.optional() }).strict();
const rate = z.string().regex(/^\d{1,16}(?:\.\d{1,4})?$/);
export const settingsSchema = z.object({
  labor_rate_per_hour: rate,
  allocation_base: z.enum(['LABOR_HOURS', 'LABOR_COST', 'QUANTITY']),
  standards: z.record(z.string().uuid(), z.object({
    material: rate, labor: rate, overhead: rate,
    expense: rate, minutes: rate, rate,
  }).strict()),
}).strict();
export type CostSettings = z.infer<typeof settingsSchema>;
export type RunInput = z.infer<typeof runSchema>;
