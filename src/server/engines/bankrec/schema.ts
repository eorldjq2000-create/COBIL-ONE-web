import { z } from 'zod';
import { isStrictKstDate } from '@/lib/finance/strictDate';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isStrictKstDate);
const periodFields = { bank_account_id: z.string().uuid(), from_date: date, to_date: date };
const ordered = (value: { from_date: string; to_date: string }) => value.from_date <= value.to_date;

export const RunSchema = z.object(periodFields).strict().refine(ordered);
export const ListSchema = z.object({ ...periodFields, cursor: z.string().uuid().optional() }).strict().refine(ordered);
export const MatchSchema = z.object({ journal_line_id: z.string().uuid(),
  open_item_id: z.string().uuid().optional() }).strict();
export const UnmatchSchema = z.object({ reason: z.string().trim().min(1).max(200) }).strict();
export const EmptySchema = z.object({}).strict();
export const IdSchema = z.string().uuid();
export type RunInput = z.infer<typeof RunSchema>;
export type MatchInput = z.infer<typeof MatchSchema>;
