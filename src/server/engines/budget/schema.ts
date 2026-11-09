import { z } from 'zod';
import { money, text, uuid, version } from '@/server/finance/w4/schema';

const budgetLine = z.object({ account_id: uuid, dimension_id: uuid.nullable().optional(),
  period_no: z.number().int().min(1).max(366), amount_krw: money }).strict();
export const budgetReadSchema = z.object({ budget_id: uuid }).strict();
export const budgetWriteSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('CREATE'), fiscal_year_id: uuid, version_no: text,
    control_mode: z.enum(['NONE','WARN','BLOCK']) }).strict(),
  z.object({ action: z.literal('SAVE'), budget_id: uuid, row_version: version,
    control_mode: z.enum(['NONE','WARN','BLOCK']), lines: z.array(budgetLine).min(1).max(500) }).strict()
    .refine(input => new Set(input.lines.map(line =>
      `${line.account_id}:${line.dimension_id ?? ''}:${line.period_no}`)).size === input.lines.length),
  z.object({ action: z.literal('SUBMIT'), budget_id: uuid, row_version: version }).strict(),
  z.object({ action: z.literal('APPROVE'), budget_id: uuid, row_version: version }).strict(),
]);

export const RunBudgetSchema = z.object({
  budget_id: z.string().uuid(),
  period_no: z.number().int().min(1).max(366),
}).strict();

export const ReadBudgetSchema = z.object({
  budget_id: z.string().uuid(),
  period_no: z.coerce.number().int().min(1).max(366),
}).strict();

export const CheckExpenseSchema = RunBudgetSchema.extend({ expense_claim_id: z.string().uuid() }).strict();
export type RunBudgetInput = z.infer<typeof RunBudgetSchema>;
export type CheckExpenseInput = z.infer<typeof CheckExpenseSchema>;
