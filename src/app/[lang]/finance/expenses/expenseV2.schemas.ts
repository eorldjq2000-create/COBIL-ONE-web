import { z } from 'zod';

const uuid = z.string().uuid();
const money = z.string().regex(/^-?\d{1,18}$/);
export const expenseClaimSchema = z.object({
  id: uuid, document_no: z.string().min(1), claimant_id: uuid,
  expense_date: z.iso.date(), status: z.string(),
});
export const expenseLineSchema = z.object({
  id: uuid, expense_claim_id: uuid, line_no: z.number().int().positive(),
  amount_krw: z.string().regex(/^\d{1,18}$/).refine(value => BigInt(value) > BigInt(0)),
  tax_amount_krw: money,
});
export const corporateCardSchema = z.object({ id: uuid, holder_member_id: uuid.nullable(), status: z.string() });
export const cardTransactionSchema = z.object({
  id: uuid, corporate_card_id: uuid, approved_at: z.iso.datetime({ offset: true }),
  amount_krw: money, merchant_name: z.string().nullable(), status: z.string(),
});
export const cardClaimSchema = z.object({
  id: uuid, card_transaction_id: uuid, expense_line_id: uuid,
  claimed_amount_krw: z.string().regex(/^\d{1,18}$/).refine(value => BigInt(value) > BigInt(0)),
});

export function sumExpenseKrw(values: readonly string[]): string {
  return values.reduce((sum, value) => sum + BigInt(value), BigInt(0)).toString();
}

export function formatExpenseKrw(value: string): string {
  return BigInt(value).toLocaleString('ko-KR');
}
