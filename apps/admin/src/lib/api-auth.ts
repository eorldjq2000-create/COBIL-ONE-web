import { authenticateOperator, OperatorError } from '../server/operatorAuth';
import type { AdminMfaOutcome, AdminMfaGraceInfo } from './auth/adminMfaPolicy';

export interface AdminAuthSuccess {
  uid: string;
  userData: { uid?: string; role: 'admin'; operatorId?: string; superAdmin?: boolean; email?: string };
  status: 200;
  error?: undefined;
  mfa?: { outcome: AdminMfaOutcome; grace?: AdminMfaGraceInfo };
}
export interface AdminAuthFailure {
  error: string;
  status: number;
  code?: string;
  uid?: undefined;
  userData?: undefined;
  mfa?: undefined;
}
export type AdminAuthResult = AdminAuthSuccess | AdminAuthFailure;

export async function verifyAdmin(request: Request, opts?: { mfaPending?: boolean }): Promise<AdminAuthResult> {
  try {
    const session = await authenticateOperator(request, opts);
    return {
      uid: session.uid, status: 200,
      userData: { uid: session.uid, role: 'admin', operatorId: session.operatorId! },
      mfa: session.mfa,
    };
  } catch (error) {
    const safe = error instanceof OperatorError ? error : new OperatorError(503, 'AUTH_UNAVAILABLE');
    return { error: safe.message, status: safe.status, code: safe.code };
  }
}
