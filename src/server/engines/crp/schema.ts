import { z } from 'zod';
import { validDate } from './calcBuckets';

const calendarDate = z.string().refine(validDate);
export const runSchema = z.object({
  mrp_run_id: z.string().uuid(),
  start_date: calendarDate,
  end_date: calendarDate,
  bucket_type: z.enum(['DAY', 'WEEK']).default('WEEK'),
  utilization_rate: z.number().int().min(0).max(100).default(85),
}).strict().refine((value) => value.start_date <= value.end_date &&
  (Date.parse(`${value.end_date}T00:00:00Z`) - Date.parse(`${value.start_date}T00:00:00Z`)) / 86400000 <= 365);

export type RunInput = z.infer<typeof runSchema>;
