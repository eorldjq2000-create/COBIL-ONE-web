export const IMPERSONATION_READABLE = [
  'sales_order',
  'shipment',
  'journal_entry',
  'stock_balance',
  'item',
  'party',
] as const;

export const IMPERSONATION_BLOCKED = [
  'payroll_run',
  'payroll_result',
  'payroll_result_line',
  'employee_sensitive',
  'bank_account',
  'api_credential',
  'mfa_secret',
  'impersonation_session',
  'impersonation_approval',
] as const;

export type ImpersonationReadable = (typeof IMPERSONATION_READABLE)[number];
export type ImpersonationBlocked = (typeof IMPERSONATION_BLOCKED)[number];
