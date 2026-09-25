import { z } from 'zod';
import { ExpenseAccountSchema, DeptKeySchema } from '@/validators/budget.schema';

export const ExpensePayloadSchema = z.object({
  idempotency_key: z.string().uuid("Invalid idempotency key format"),
  title: z.string().min(1, "Title is required"),
  category: z.enum(["FIXED", "VARIABLE"]),
  amount: z.number().int("Amount must be an integer to prevent floating-point errors").min(1, "Amount must be at least 1"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  branch: z.string().min(1, "Branch is required"),
  memo: z.string().optional(),
  account_code: ExpenseAccountSchema.default('848'),
  department_id: DeptKeySchema.nullable().default(null),
});

export type ExpensePayload = z.infer<typeof ExpensePayloadSchema>;

