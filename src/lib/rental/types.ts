export type RentalStatus =
  | 'DRAFT'
  | 'ACTIVE'
  | 'RETURN_REQUESTED'
  | 'RETURNED'
  | 'TERMINATED';

export type ContractKind = 'RENTAL' | 'LEASE';

export type ContractType = 'SimpleRent' | 'PeriodicRent' | 'FinancialLease';

export interface RentalContract {
  id: string;
  contract_no: string;
  kind: ContractKind;
  asset_id: string;
  asset_name: string;
  client_id: string;
  client_name: string;
  start_date: string;
  end_date: string;
  monthly_fee: number;
  deposit: number;
  billing_day: number;
  status: RentalStatus;
  next_billing_date: string;
  branch_uid: string;
  contract_type?: ContractType;
  notes?: string;
  created_at?: string;
  created_by?: string;
  updated_at?: string;
  updated_by?: string;
}

export interface RentalHistoryItem {
  id: string;
  contract_id: string;
  action: 'CREATE' | 'STATUS_CHANGE' | 'BILLING' | 'RETURN' | 'TERMINATE';
  from_status?: RentalStatus;
  to_status: RentalStatus;
  note?: string;
  performed_by: string;
  performed_at: string;
}

export type BillingStatus = 'PENDING' | 'BILLED' | 'PAID' | 'FAILED';

export interface RentalBillingRecord {
  id: string;
  contract_id: string;
  contract_no: string;
  kind: ContractKind;
  billing_month: string;
  billing_date: string;
  amount: number;
  vat: number;
  total_amount: number;
  status: BillingStatus;
  voucher_id?: string;
  branch_uid: string;
  created_at?: string;
}

export interface ReturnSettlement {
  refundDeposit: number;
  unpaidFees: number;
  damageCost: number;
  netSettlement: number;
}
