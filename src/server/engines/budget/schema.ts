import { z } from 'zod';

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
