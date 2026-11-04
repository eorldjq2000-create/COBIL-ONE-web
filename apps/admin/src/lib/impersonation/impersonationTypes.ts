export type ImpersonationGrantStatus = 'OPEN' | 'USED' | 'REVOKED' | 'EXPIRED';
export type ImpersonationSessionStatus = 'ACTIVE' | 'ENDED' | 'EXPIRED';

export interface ImpersonationSessionSummary {
  sid: string;
  company_code: string;
  admin_uid: string;
  target_uid?: string;
  started_at: string;
  expires_at: string;
  status: ImpersonationSessionStatus;
  ended_at?: string;
  ended_by?: string;
}

export interface StartImpersonationInput {
  company_code: string;
  code: string;
  mfa_code?: string;
}

export interface EndImpersonationInput {
  sid: string;
}
