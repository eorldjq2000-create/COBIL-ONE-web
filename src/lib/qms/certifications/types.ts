export type CertificationStatus =
  | 'DRAFT'
  | 'ACTIVE'
  | 'AUDIT_PENDING'
  | 'SUSPENDED'
  | 'EXPIRED'
  | 'REVOKED'
  | 'CANCELLED';

export type CertificationUrgency =
  | 'EXPIRED'
  | 'EXPIRE_D30'
  | 'EXPIRE_D60'
  | 'SURVEILLANCE_D30'
  | 'SURVEILLANCE_D60'
  | 'NORMAL';

export interface CertificationRecord {
  id: string;
  company_code: string;
  branch_uid: string | null;
  type: string;
  name: string;
  body: string;
  cert_no: string;
  issued: string;
  expires: string;
  surveillance_dates: string[];
  doc_ids: string[];
  ncr_ids: string[];
  status: CertificationStatus;
  cost_won: number;
  notes: string;
  created_at: string | Date;
  created_by: string;
  updated_at: string | Date;
  updated_by: string;
}

export type CertificationHistoryAction =
  | 'CREATE'
  | 'TRANSITION'
  | 'UPDATE'
  | 'DOC_ATTACH'
  | 'EXPENSE_RECORD';

export interface CertificationHistory {
  id: string;
  certification_id: string;
  action: CertificationHistoryAction;
  from_status?: CertificationStatus;
  to_status?: CertificationStatus;
  reason?: string;
  note?: string;
  recorded_at: string | Date;
  recorded_by: string;
  recorded_by_name?: string;
}

export interface UserContext {
  uid: string;
  user_name?: string;
  role?: string;
  branch_uid?: string | null;
}
