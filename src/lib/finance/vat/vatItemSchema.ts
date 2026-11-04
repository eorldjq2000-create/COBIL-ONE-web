import { z } from 'zod';
import crypto from 'crypto';

export const vatItemSchema = z
  .object({
    kind: z.enum(['SALES', 'PURCHASE']),
    doc_type: z.enum(['TAX_INVOICE', 'INVOICE', 'CASH_RECEIPT', 'CARD']),
    approval_no: z.string().optional(),
    issue_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'issue_date must be YYYY-MM-DD'),
    counterparty_biz_no: z.string().regex(/^\d{10}$/, 'counterparty_biz_no must be 10 digits').optional(),
    counterparty_name: z.string(),
    supply: z.number().int().min(0, 'supply must be non-negative integer'),
    vat: z.number().int('vat must be an integer'),
    source: z.string().min(1).default('EXCEL'),
  })
  .strict();

export type VatItem = z.infer<typeof vatItemSchema>;

export const saveItemsSchema = z
  .array(vatItemSchema)
  .max(2000, '최대 2,000행까지 등록 가능합니다.');

export const saveVatItemsBodySchema = z
  .object({
    action: z.literal('SAVE_ITEMS'),
    items: saveItemsSchema,
  })
  .strict();

export function getQuarterFromDate(dateStr: string): string {
  const [yearStr, monthStr] = dateStr.split('-');
  const month = parseInt(monthStr || '1', 10);
  const q = Math.ceil(Math.min(Math.max(month, 1), 12) / 3);
  return `${yearStr}Q${q}`;
}

export function buildVatDocId(
  item: VatItem,
  fingerprintMap?: Map<string, number>
): string {
  const isTaxOrCash = item.doc_type === 'TAX_INVOICE' || item.doc_type === 'CASH_RECEIPT';
  const cleanApproval = item.approval_no?.trim();

  if (isTaxOrCash && cleanApproval && cleanApproval.length > 0) {
    return cleanApproval.replace(/\//g, '_');
  }

  const bizNo = item.counterparty_biz_no || '';
  const baseKey = `${item.kind}|${item.doc_type}|${item.issue_date}|${bizNo}|${item.supply}|${item.vat}`;

  let seq = 1;
  if (fingerprintMap) {
    seq = (fingerprintMap.get(baseKey) || 0) + 1;
    fingerprintMap.set(baseKey, seq);
  }

  const raw = `${baseKey}|${seq}`;
  return crypto.createHash('sha256').update(raw).digest('hex');
}
