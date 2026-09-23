export interface AuthGateOptions {
  allowPending?: boolean;
  allowWithdrawn?: boolean;
}

export type AuthGateFailureCode = 'ACCOUNT_BLOCKED' | 'ACCOUNT_WITHDRAWN' | 'APPROVAL_PENDING';

export type AuthGateResult =
  | { ok: true }
  | { ok: false; status: 403; code: AuthGateFailureCode };

// D1·D25 대기: 필드 누락 사용자와 email_verified 는 센서스 후 결정
export function evaluateAccess(
  userDoc: Record<string, unknown>,
  opts?: AuthGateOptions
): AuthGateResult {
  // 1) 차단된 계정: is_blocked === true
  if (userDoc.is_blocked === true) {
    return { ok: false, status: 403, code: 'ACCOUNT_BLOCKED' };
  }

  // 2) 탈퇴된 계정: is_withdrawn === true 또는 status === 'WITHDRAWN'
  if (userDoc.is_withdrawn === true || userDoc.status === 'WITHDRAWN') {
    if (!opts?.allowWithdrawn) {
      return { ok: false, status: 403, code: 'ACCOUNT_WITHDRAWN' };
    }
  }

  // 3) 승인 대기 계정: role !== 'master' 이고 is_approved === false (명시적 false만)
  if (userDoc.role !== 'master' && userDoc.is_approved === false) {
    if (!opts?.allowPending) {
      return { ok: false, status: 403, code: 'APPROVAL_PENDING' };
    }
  }

  return { ok: true };
}
