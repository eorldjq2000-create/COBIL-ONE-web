import { z } from 'zod';
import { isDate, MAX_KRW } from './calc';

const uuid = z.uuid().transform(value => value.toLowerCase());
const date = z.string().refine(isDate);
const amount = z.string().refine(value => /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= MAX_KRW);
const foreign = z.string().regex(/^\d{1,16}(\.\d{1,4})?$/).refine(value => /[1-9]/.test(value));
const pair = z.object({
  debit_journal_line_id: uuid,
  credit_journal_line_id: uuid,
  amount_krw: amount,
  amount_foreign: foreign.optional(),
}).strict().refine(value => value.debit_journal_line_id !== value.credit_journal_line_id);

export const runSchema = z.object({
  journal_entry_ids: z.array(uuid).max(100).default([]),
  allocations: z.array(pair).max(100).default([]),
  allocated_on: date.optional(),
}).strict().refine(value => value.journal_entry_ids.length + value.allocations.length > 0)
  .refine(value => new Set(value.journal_entry_ids).size === value.journal_entry_ids.length);

export const readSchema = z.object({
  as_of: date.optional(),
  party_id: uuid.optional(),
  account_id: uuid.optional(),
  journal_entry_id: uuid.optional(),
  ledger_side: z.enum(['AR','AP']).optional(),
  transaction_currency: z.string().regex(/^[A-Z]{3}$/).optional(),
}).strict();

export type RunInput = z.infer<typeof runSchema>;
export type ReadInput = z.infer<typeof readSchema>;
