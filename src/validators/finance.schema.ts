import { z } from 'zod';

export const ExpensePayloadSchema = z.object({
  idempotency_key: z.string().uuid("Invalid idempotency key format"),
  title: z.string().min(1, "Title is required"),
  category: z.enum(["FIXED", "VARIABLE"]),
  amount: z.number().int("Amount must be an integer to prevent floating-point errors"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  branch: z.string().min(1, "Branch is required"),
  memo: z.string().optional()
});

export type ExpensePayload = z.infer<typeof ExpensePayloadSchema>;
