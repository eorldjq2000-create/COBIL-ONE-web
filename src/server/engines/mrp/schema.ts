import { z } from 'zod';

const uuid = () => z.string().uuid().transform((value) => value.toLowerCase());

export const runSchema = z.object({
  mps_plan_id: uuid(),
  previous_run_id: uuid().optional(),
}).strict();

export type RunInput = z.infer<typeof runSchema>;

export const listSchema = z.object({
  mps_plan_id: uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();
