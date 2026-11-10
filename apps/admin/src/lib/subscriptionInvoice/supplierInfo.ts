import { getBillingConfig, type BillingSupplierInfo, type BillingEnv } from '@/config/billing';
import type { IssueSubscriptionResult } from './types';

export type SupplierInfo = BillingSupplierInfo;

export function getSupplierInfo(env?: BillingEnv): SupplierInfo | null {
  return getBillingConfig(env).supplierInfo;
}

export function getSupplierInvoiceFields(env?: BillingEnv) {
  const supplier = getSupplierInfo(env);
  return supplier ? {
    supplier_corp_num: supplier.corp_num,
    supplier_corp_name: supplier.corp_name,
    supplier_ceo_name: supplier.ceo_name,
    supplier_addr: supplier.addr,
    supplier_email: supplier.email,
  } : null;
}

export function supplierNotConfigured(invoice_id: string): IssueSubscriptionResult {
  return {
    ok: false, invoice_id, status: 'FAILED', code: 'SUPPLIER_NOT_CONFIGURED',
    httpStatus: 400, message: '공급자 정보가 설정되지 않았습니다.',
  };
}
