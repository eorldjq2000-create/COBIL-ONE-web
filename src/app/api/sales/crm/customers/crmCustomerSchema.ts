import { z } from 'zod';

export const crmCustomerBaseSchema = z.object({
  customer_name: z
    .string()
    .trim()
    .min(1, '고객사명은 필수입니다.')
    .max(100, '고객사명은 100자 이하이어야 합니다.'),
  business_number: z
    .string()
    .trim()
    .regex(/^[\d-]*$/, '사업자등록번호는 숫자와 하이픈만 입력 가능합니다.')
    .optional()
    .or(z.literal('')),
  contact_person: z.string().trim().max(100).optional().or(z.literal('')),
  contact_phone: z.string().trim().max(50).optional().or(z.literal('')),
  contact_email: z
    .string()
    .trim()
    .email('올바른 이메일 형식이 아닙니다.')
    .optional()
    .or(z.literal('')),
  customer_grade: z.enum(['A', 'B', 'C', 'D']).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
  notes: z.string().max(1000, '메모는 1000자 이하이어야 합니다.').optional().or(z.literal('')),
});

export const crmCustomerUpdateSchema = crmCustomerBaseSchema.partial();

export interface CrmCustomerRecord {
  id: string;
  customer_code: string;
  customer_number: string;
  customer_name: string;
  company_name: string;
  business_number: string;
  contact_person: string;
  contact_name: string;
  contact_phone: string;
  contact_email: string;
  customer_grade: 'A' | 'B' | 'C' | 'D';
  grade: string;
  status: 'ACTIVE' | 'INACTIVE';
  notes: string;
  is_deleted?: boolean;
  retention_until?: string;
  created_by?: string;
  created_by_name?: string;
  created_at?: string;
  updated_by?: string;
  updated_at?: string;
  deleted_by?: string;
  deleted_at?: string;
  [key: string]: any;
}

export function normalizeCustomerPayload(body: any): Record<string, any> {
  if (!body || typeof body !== 'object') return {};
  // credit_limit and ar_balance are ignored/stripped
  const { credit_limit: _cl, ar_balance: _ab, ...rest } = body;
  return {
    ...rest,
    customer_name: rest.customer_name !== undefined ? rest.customer_name : rest.company_name,
    contact_person: rest.contact_person !== undefined ? rest.contact_person : rest.contact_name,
    customer_grade: rest.customer_grade !== undefined ? rest.customer_grade : rest.grade,
  };
}

export function readCustomer(doc: any): CrmCustomerRecord {
  if (!doc || typeof doc !== 'object') return doc;
  const customer_name = doc.customer_name ?? doc.company_name ?? '';
  const contact_person = doc.contact_person ?? doc.contact_name ?? '';
  const customer_grade = (doc.customer_grade ?? doc.grade ?? 'C') as 'A' | 'B' | 'C' | 'D';
  const customer_code = doc.customer_code ?? doc.customer_number ?? '';

  return {
    ...doc,
    customer_name,
    company_name: customer_name,
    contact_person,
    contact_name: contact_person,
    customer_grade,
    grade: customer_grade,
    customer_code,
    customer_number: customer_code,
    business_number: doc.business_number ?? '',
    contact_phone: doc.contact_phone ?? '',
    contact_email: doc.contact_email ?? '',
    status: doc.status ?? 'ACTIVE',
    notes: doc.notes ?? '',
  };
}
