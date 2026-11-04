import { z } from 'zod';
import type { ModificationInput } from '../modification';
import { BuyerInputSchema, buyerSnapshot } from './snapshots';

const InvoiceId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const Ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Amount = z.number().int().refine((v) => Number.isSafeInteger(v));

export const IssueBodySchema = z.object({
  invoice_id: InvoiceId,
  buyer: BuyerInputSchema.optional(),
  item_name: z.string().trim().max(100).optional(),
  confirm_duplicate: z.boolean().optional(),
});

export const ModifyBodySchema = z.object({
  invoice_id: InvoiceId,
  reason: z.number().int().min(1).max(6),
  input: z
    .object({
      change_supply: Amount,
      change_date: Ymd,
      return_supply: Amount,
      return_date: Ymd,
      cancel_date: Ymd,
      letter_of_credit_date: Ymd,
      zero_tax_rate: z.boolean(),
      corrected_supply: Amount,
      corrected_tax: Amount,
      write_date: Ymd,
      corrected_buyer: BuyerInputSchema,
    })
    .partial()
    .optional(),
});

export const CancelBodySchema = z.object({
  invoice_id: InvoiceId,
  // eslint-disable-next-line no-control-regex
  memo: z.string().trim().min(1).max(100).refine((v) => !/[\u0000-\u001f\u007f]/.test(v)),
});

export const RefreshBodySchema = z.object({ invoice_id: InvoiceId });

export function toModificationInput(raw: z.infer<typeof ModifyBodySchema>['input']): ModificationInput {
  if (!raw) return {};
  const { corrected_buyer, ...rest } = raw;
  return { ...rest, ...(corrected_buyer ? { corrected_buyer: buyerSnapshot(corrected_buyer) } : {}) };
}
