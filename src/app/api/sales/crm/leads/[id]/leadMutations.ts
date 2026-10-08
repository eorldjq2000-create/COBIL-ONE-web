import { z } from 'zod';
import { crmCustomerBaseSchema } from '../../customers/crmCustomerSchema';

export const leadStatusEnum = z.enum(['NEW', 'CONTACTED', 'QUALIFIED', 'LOST']);

export const leadPatchSchema = z.object({
  status: leadStatusEnum,
});

export function buildLeadPatchPayload(
  status: 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'LOST',
  uid: string,
  now: string
) {
  return {
    status,
    updated_at: now,
    updated_by: uid,
  };
}

export function buildLeadDeletePayload(uid: string, now: string) {
  return {
    is_deleted: true,
    deleted_at: now,
    deleted_by: uid,
    updated_at: now,
    updated_by: uid,
  };
}

export function generateFallbackCustomerCode(): string {
  const kst = new Date(Date.now() + 9 * 3600 * 1000);
  const ym = `${kst.getUTCFullYear()}${String(kst.getUTCMonth() + 1).padStart(2, '0')}`;
  return `CU-${ym}-00001`;
}

interface ValidateAndBuildParams {
  lead: any;
  leadId: string;
  customer_code: string;
  uid: string;
  user_name: string;
  now: string;
}

export function validateAndBuildCustomerRecord(params: ValidateAndBuildParams) {
  const { lead, leadId, customer_code, uid, user_name, now } = params;

  const candidate = {
    customer_name: lead.company_name,
    contact_person: lead.contact_name,
    contact_phone: lead.contact_phone || '',
    contact_email: lead.contact_email || '',
    notes: lead.notes || '',
    customer_grade: 'C' as const,
    status: 'ACTIVE' as const,
  };

  const parsed = crmCustomerBaseSchema.safeParse(candidate);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      success: false as const,
      error: firstIssue ? firstIssue.message : '유효하지 않은 고객사 데이터입니다.',
    };
  }

  const data = parsed.data;
  const customerRecord = {
    customer_name: data.customer_name,
    company_name: data.customer_name,
    customer_code,
    customer_number: customer_code,
    business_number: data.business_number || '',
    contact_person: data.contact_person || '',
    contact_name: data.contact_person || '',
    contact_phone: data.contact_phone || '',
    contact_email: data.contact_email || '',
    customer_grade: data.customer_grade || 'C',
    grade: data.customer_grade || 'C',
    status: data.status || 'ACTIVE',
    notes: data.notes || '',
    is_deleted: false,
    source_lead_id: leadId,
    created_by: uid,
    created_by_name: user_name || '담당자',
    created_at: now,
    updated_at: now,
  };

  return {
    success: true as const,
    customerRecord,
  };
}

export function buildConvertLeadPayload(customerId: string, uid: string, now: string) {
  return {
    status: 'CONVERTED' as const,
    converted_customer_id: customerId,
    converted_at: now,
    updated_at: now,
    updated_by: uid,
  };
}
