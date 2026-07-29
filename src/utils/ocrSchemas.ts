import { z } from 'zod';

export const BusinessCardSchema = z.object({
  client_name: z.string().nullable().optional(),
  contact: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
});

export const TaxInvoiceSchema = z.object({
  client_name: z.string().nullable().optional(),
  supply_amount: z.number().nullable().optional(),
  vat_amount: z.number().nullable().optional(),
});

export const JournalEntrySchema = z.object({
  document_type: z.enum(['영수증', '세금계산서']).nullable().optional(),
  business_number: z.string().nullable().optional(),
  company_name: z.string().nullable().optional(),
  issue_date: z.string().nullable().optional(),
  supply_amount: z.number().nullable().optional(),
  tax_amount: z.number().nullable().optional(),
  total_amount: z.number().nullable().optional(),
  account_code: z.string().nullable().optional(),
  account_name: z.string().nullable().optional(),
  transaction_type: z.enum(['IN', 'OUT']).nullable().optional(),
  payment_method: z.enum(['CASH', 'BANK', 'CARD']).nullable().optional(),
  summary_report: z.string().nullable().optional(),
  reasoning: z.string().nullable().optional()
});

export function sanitizeOcrData<T>(schema: z.ZodSchema<T>, data: any): T {
  try {
    return schema.parse(data);
  } catch (error) {
    console.error('Zod Validation Error on OCR Data:', error);
    // return a safe fallback or let it throw so error boundary catches it
    throw new Error('OCR_SANITIZATION_FAILED');
  }
}
