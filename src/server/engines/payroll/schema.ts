import { z } from 'zod';
import { HttpError } from '@/server/http/errors';

export const ZERO = BigInt(0);
export const MAX_KRW = BigInt('9223372036854775807');
const moneyPattern = /^\d{1,19}$/;
export const money = z.string().regex(moneyPattern)
  .refine((value) => moneyPattern.test(value) && BigInt(value) <= MAX_KRW);
const uuid = z.string().uuid().transform((value) => value.toLowerCase());
export const taxOptions = z.object({
  dependents: z.number().int().min(1).max(100).default(1),
  children: z.number().int().min(0).max(100).default(0),
  rate: z.union([z.literal(80), z.literal(100), z.literal(120)]).default(100),
}).strict().refine((value) => value.children < value.dependents);
export type TaxOptions = z.infer<typeof taxOptions>;
export const formula = z.object({
  kind: z.enum(['FIXED', 'WORKED_MINUTES', 'OVERTIME_MINUTES']),
  amount_krw: money,
  employee_id: uuid.optional(),
  tax_category: z.literal('MEALS').optional(),
}).strict();
export const runInput = z.object({
  employee_ids: z.array(uuid).min(1).max(500)
    .refine((ids) => new Set(ids).size === ids.length),
  payment_date: z.string().date().optional(),
  tax_options: z.array(z.object({
    employee_id: uuid, options: taxOptions,
  }).strict()).max(500).default([]),
}).strict().superRefine((input, ctx) => {
  const ids = input.tax_options.map((row) => row.employee_id);
  if (new Set(ids).size !== ids.length || ids.some((id) => !input.employee_ids.includes(id))) {
    ctx.addIssue({ code: 'custom', message: 'Invalid employee tax options' });
  }
});

export function invalidInput(): never {
  throw new HttpError(400, 'INVALID_PAYROLL_INPUT', '급여 계산 입력을 확인해 주세요');
}

export function checked(value: bigint): bigint {
  if (value < ZERO || value > MAX_KRW) invalidInput();
  return value;
}

export function parseMoney(value: unknown): bigint {
  const parsed = money.safeParse(value);
  if (!parsed.success) invalidInput();
  return BigInt(parsed.data);
}

export function validateDate(value: string): void {
  if (!z.string().date().safeParse(value).success || !value.startsWith('2026-')) invalidInput();
}
