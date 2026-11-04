export interface TaxInvoice {
  id: string;
  date: string;
  type: string;
  client: string;
  supply_amount: number;
  tax_amount: number;
  status: string;
  app_no: string;
  client_id?: string;
  // TI-3 발행 흐름 필드(옛 문서엔 없음)
  issue_state?: string;
  issue_type?: string;
  nts_status?: string;
  nts_confirm_no?: string;
  provider_env?: string;
  reconcile_state?: string;
  write_date?: string;
  [key: string]: unknown;
}

export interface CardTransaction {
  id: string;
  card_no: string;
  approved_at: string;
  merchant_name: string;
  amount: number;
  deductibleStatus?: 'DEDUCTIBLE' | 'NON_DEDUCTIBLE';
  categoryRecommendation?: string;
}
