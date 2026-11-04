export type PrivacyRequestType =
  | 'ACCESS'
  | 'CORRECTION'
  | 'DELETION'
  | 'SUSPENSION'
  | 'WITHDRAW_CONSENT';

export type PrivacyRequestStatus =
  | 'RECEIVED'
  | 'FORWARDED'
  | 'IN_PROGRESS'
  | 'DONE'
  | 'REJECTED';

export type ReceivedVia = 'EMAIL' | 'SUPPORT' | 'CUSTOMER_ADMIN';

export interface PrivacyHistoryItem {
  at: string;
  by: string;
  action: string;
  note?: string;
}

export interface PrivacyRequest {
  id: string;
  company_code: string;
  type: PrivacyRequestType;
  subject_ref: string;
  received_at: string;
  received_via: ReceivedVia;
  due_at: string;
  status: PrivacyRequestStatus;
  history: PrivacyHistoryItem[];
  result_note?: string;
  created_at?: string;
  updated_at?: string;
  deadline_alert_sent?: {
    d3?: boolean;
    d1?: boolean;
    overdue?: boolean;
  };
}
