export type SubscriptionInvoiceStatus =
  | 'PENDING'
  | 'ISSUED'
  | 'FAILED'
  | 'BLOCKED_NO_BIZINFO'
  | 'PROVIDER_NOT_CONFIGURED';

export type SubscriptionInvoiceIssueType = 'NORMAL' | 'MODIFY';

export interface SubscriptionInvoiceHistoryItem {
  timestamp: string;
  action: string;
  actor?: string;
  note?: string;
  status?: SubscriptionInvoiceStatus;
}

export interface SubscriptionInvoiceDoc {
  invoice_id: string;
  payment_id: string;
  company_code: string;
  user_id?: string;
  amount: number;
  supply: number;
  vat: number;
  status: SubscriptionInvoiceStatus;
  issue_type: SubscriptionInvoiceIssueType;
  modify_code?: number;
  refund_seq?: number;
  mgt_key?: string;
  nts_status?: string;
  nts_confirm_no?: string;
  org_nts_confirm_no?: string;
  buyer_corp_num?: string;
  buyer_corp_name?: string;
  buyer_ceo_name?: string;
  buyer_addr?: string;
  buyer_email?: string;
  supplier_corp_num: string;
  supplier_corp_name: string;
  supplier_ceo_name: string;
  supplier_addr: string;
  supplier_email?: string;
  issue_attempt: number;
  last_error?: string | null;
  history: SubscriptionInvoiceHistoryItem[];
  created_at: string;
  updated_at: string;
}

export interface IssueSubscriptionResult {
  ok: boolean;
  invoice_id: string;
  status: SubscriptionInvoiceStatus;
  message?: string;
  code?: string;
  httpStatus?: number;
  invoice?: SubscriptionInvoiceDoc;
}

export interface PopbillProviderCredentials {
  link_id: string;
  secret_key: string;
  mode: 'test' | 'live';
}

export interface PopbillConfigStatus {
  configured: boolean;
  credentials?: PopbillProviderCredentials;
  reason?: string;
}
