export type InsuranceStatusState = 'ACTIVE' | 'LOST' | 'NOT_ENROLLED';

export interface InsuranceCoverage {
  pension: boolean;
  health: boolean;
  employment: boolean;
  industrial: boolean;
}

export interface InsuranceStatus {
  uid: string;
  employee_name: string;
  work_type: string;
  coverage: InsuranceCoverage;
  acquired_at: string | null;
  lost_at: string | null;
  standard_monthly_income: number | null;
  state: InsuranceStatusState;
  updated_at: string;
  updated_by: string;
  branch_uid?: string | null;
}

export type InsuranceEventType = 'ACQUIRE' | 'LOSE';

export type InsuranceEventSource =
  | 'REGISTER_STAFF'
  | 'APPROVE_STAFF'
  | 'REVOKE'
  | 'LEAVE_COMPANY'
  | 'WORK_TYPE'
  | 'RECONCILE'
  | 'MANUAL';

export type InsuranceFilingState = 'DRAFT' | 'EXPORTED' | 'FILED';

export interface InsuranceEvent {
  id: string;
  type: InsuranceEventType;
  uid: string;
  employee_name: string;
  event_date: string;
  reason_code?: string;
  source: InsuranceEventSource;
  filing_state: InsuranceFilingState;
  exported_at?: string | null;
  layoutVerified: false;
  branch_uid?: string | null;
  created_at: string;
}

export interface WorkerInsuranceShare {
  pension: number;
  health: number;
  ltc: number;
  employment: number;
}

export interface EmployerInsuranceShare {
  pension: number;
  health: number;
  ltc: number;
  employment: number;
  industrial: number | null;
}

export interface InsurancePremiumLedgerRow {
  month: string;
  uid: string;
  payroll_id: string;
  insurable_base: number;
  worker: WorkerInsuranceShare;
  employer: EmployerInsuranceShare;
  rates_version: string;
  verified: false;
  mismatch_flags: string[];
  branch_uid?: string | null;
}
