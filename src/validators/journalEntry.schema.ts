import { z } from 'zod';

// 🚀 [Phase 5] 클라이언트 변조 방어 Zod 스키마 (엄격한 타입 검증)
export const JournalLineSchema = z.object({
  account_code: z.string().min(1).max(20),
  account_name: z.string().optional().nullable(),
  debit: z.number().int().nonnegative('Debit must be a non-negative integer'),
  credit: z.number().int().nonnegative('Credit must be a non-negative integer'),
  memo: z.string().optional().nullable(),
}).strip().refine(
  (line) => (line.debit > 0 && line.credit === 0) || (line.credit > 0 && line.debit === 0),
  { message: '한 줄은 차변(debit) 또는 대변(credit) 중 하나만 0보다 커야 합니다.' }
);

export type JournalLine = z.infer<typeof JournalLineSchema>;

export const JournalEntrySchema = z.object({
  type: z.enum(['income', 'expense', 'transfer', 'MANUAL']),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format (YYYY-MM-DD)'),
  total_amount: z.number().int().nonnegative('Amount must be a positive integer or 0'),
  description: z.string().min(1, 'Description is required'),
  status: z.enum(['DRAFT', 'POSTED']).optional().default('POSTED'),
  client_id: z.string().optional().nullable(),
  client_name: z.string().optional().nullable(),
  project_id: z.string().optional().nullable(),
  project_name: z.string().optional().nullable(),
  lines: z.array(JournalLineSchema).optional(),
  receipt_url: z.string().url().optional().nullable(),
  method: z.string().optional().nullable(),
  tax_amount: z.number().optional().nullable(),
  supply_amount: z.number().optional().nullable(),
  category: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  source: z.string().optional().nullable(),
  source_doc_id: z.string().optional().nullable(),
  branch: z.string().optional().nullable(),
  raw_ocr_text: z.string().optional().nullable(),
  ocr_raw_text: z.string().optional().nullable(),
  r2_object_key: z.string().optional().nullable(),
  created_at: z.any().optional(),
  created_by: z.string().optional().nullable(),
  creator_name: z.string().optional().nullable(),
  id: z.string().optional().nullable(),
  vendor_name: z.string().optional().nullable(),
  entry_date: z.string().optional().nullable(),
  voucher_type: z.string().optional().nullable(),
  account_title: z.string().optional().nullable(),
  amount: z.number().optional().nullable(),
  department_id: z.string().optional().nullable(),
  post_review: z.enum(['PENDING', 'DONE']).optional().nullable(),
  post_reviewed_by: z.string().optional().nullable(),
  post_reviewed_at: z.string().optional().nullable(),
  department_assigned_by: z.string().optional().nullable(),
  department_assigned_at: z.string().optional().nullable(),
}).strip();

export type JournalEntry = z.infer<typeof JournalEntrySchema>;

export const PayloadSchema = z.union([JournalEntrySchema, z.array(JournalEntrySchema)]);

// 🚀 클라이언트 입력 전용 스키마: source, source_doc_id, id, amount 등 서버 전용 필드 제외 및 strip()으로 알 수 없는 키 버림
export const ClientJournalEntrySchema = z.object({
  type: z.enum(['income', 'expense', 'transfer', 'MANUAL']),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format (YYYY-MM-DD)'),
  total_amount: z.number().int().nonnegative('Amount must be a positive integer or 0'),
  description: z.string().min(1, 'Description is required'),
  status: z.enum(['DRAFT', 'POSTED']).optional().default('POSTED'),
  client_id: z.string().optional().nullable(),
  client_name: z.string().optional().nullable(),
  project_id: z.string().optional().nullable(),
  project_name: z.string().optional().nullable(),
  lines: z.array(JournalLineSchema).optional(),
  receipt_url: z.string().url().optional().nullable(),
  method: z.string().optional().nullable(),
  tax_amount: z.number().optional().nullable(),
  supply_amount: z.number().optional().nullable(),
  category: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  branch: z.string().optional().nullable(),
  raw_ocr_text: z.string().optional().nullable(),
  ocr_raw_text: z.string().optional().nullable(),
  r2_object_key: z.string().optional().nullable(),
  vendor_name: z.string().optional().nullable(),
  entry_date: z.string().optional().nullable(),
  voucher_type: z.string().optional().nullable(),
  account_title: z.string().optional().nullable(),
}).strip();

export type ClientJournalEntry = z.infer<typeof ClientJournalEntrySchema>;

export const ClientPayloadSchema = z.union([ClientJournalEntrySchema, z.array(ClientJournalEntrySchema)]);

/**
 * 차대 균형 및 총액 일치 검증 함수
 * - lines 비어 있거나 Σ차≠Σ대≠total_amount 면 Error throw
 */
export function assertBalanced(entry: {
  lines?: Array<{ debit: number; credit: number }>;
  total_amount: number;
}): boolean {
  if (!entry.lines || !Array.isArray(entry.lines) || entry.lines.length === 0) {
    throw new Error('전표 분개 줄(lines)이 비어 있습니다.');
  }
  const sumDebit = entry.lines.reduce((acc, l) => acc + (Number(l.debit) || 0), 0);
  const sumCredit = entry.lines.reduce((acc, l) => acc + (Number(l.credit) || 0), 0);
  if (sumDebit !== sumCredit || sumDebit !== entry.total_amount) {
    throw new Error('차변과 대변 합계가 일치하지 않습니다.');
  }
  return true;
}
