export type ImpersonationGrantStatus = 'OPEN' | 'USED' | 'REVOKED' | 'EXPIRED';
export type ImpersonationSessionStatus = 'ACTIVE' | 'ENDED' | 'EXPIRED';

export interface ImpersonationGrantDoc {
  company_code: string;
  granted_by: string;
  code_hash: string;
  expires_at: any; // Timestamp or ISO string
  max_minutes: number;
  status: ImpersonationGrantStatus;
  created_at: any;
  used_at?: any;
  revoked_at?: any;
  revoked_by?: string;
}

export interface ImpersonationSessionDoc {
  sid: string;
  grant_id: string;
  company_code: string;
  admin_uid: string;
  target_uid: string;
  started_at: any;
  expires_at: any;
  status: ImpersonationSessionStatus;
  ended_at?: any;
  ended_by?: 'ADMIN' | 'CUSTOMER' | 'TIMEOUT';
}

export interface ImpersonationAuditEvent {
  path: string;
  method: string;
  admin_uid: string;
  timestamp: any;
}

export interface ImpersonationGateFailure {
  ok: false;
  error: 'IMPERSONATION_READ_ONLY' | 'IMPERSONATION_ROUTE_BLOCKED' | 'IMPERSONATION_SESSION_EXPIRED' | 'IMPERSONATION_SESSION_INVALID';
  code: string;
  status: number;
}

export interface ImpersonationGateSuccess {
  ok: true;
}

export type ImpersonationGateResult = ImpersonationGateSuccess | ImpersonationGateFailure;
