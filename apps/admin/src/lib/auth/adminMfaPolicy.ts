export const ADMIN_MFA_GRACE_MS = 72 * 3600 * 1000; // 3일 (72시간)
export const ADMIN_MFA_GRACE_LOGINS = 3; // 3회까지 유예, 4회째 차단
export const ADMIN_MFA_CLAIM = 'admin_mfa_auth_time';
export const ADMIN_MFA_ISSUER = 'COBIL-ADMIN';
export const MAX_FAILS = 10;
export const LOCK_MS = 15 * 60 * 1000; // 15분
export const PENDING_TTL_MS = 10 * 60 * 1000; // 10분

export type AdminMfaOutcome = 'ok' | 'grace' | 'challenge' | 'enroll' | 'not_configured';

export interface AdminMfaGraceInfo {
  msLeft: number;
  loginsLeft: number;
}

export interface AdminMfaPatch {
  mfa_grace_started_at?: Date | any;
  mfa_grace_logins?: number;
  mfa_grace_last_auth_time?: number;
}

export interface EvaluateAdminMfaResult {
  outcome: AdminMfaOutcome;
  patch?: AdminMfaPatch;
  grace?: AdminMfaGraceInfo;
}

export function toMillis(val: any): number | null {
  if (!val) return null;
  if (typeof val === 'number') return val;
  if (typeof val.toMillis === 'function') return val.toMillis();
  if (val instanceof Date) return val.getTime();
  if (typeof val.seconds === 'number') {
    return val.seconds * 1000 + (val.nanoseconds ? Math.floor(val.nanoseconds / 1000000) : 0);
  }
  if (typeof val._seconds === 'number') {
    return val._seconds * 1000 + (val._nanoseconds ? Math.floor(val._nanoseconds / 1000000) : 0);
  }
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

/**
 * 순수 정책 평가 함수 evaluateAdminMfa
 * 사장님 결정 D20: 유예 = 3일과 로그인 3회 중 먼저 끝나는 쪽
 */
export function evaluateAdminMfa(
  adminData: Record<string, any> | null | undefined,
  tokenPayload: { auth_time?: any; [key: string]: any } | null | undefined,
  nowMs: number = Date.now(),
  configured: boolean = true
): EvaluateAdminMfaResult {
  const isEnrolled = adminData?.mfa_enabled === true;
  const authTime = typeof tokenPayload?.auth_time === 'number' ? tokenPayload.auth_time : NaN;

  // 1. auth_time 이 숫자가 아님 -> 실패 폐쇄
  if (Number.isNaN(authTime)) {
    return { outcome: isEnrolled ? 'challenge' : 'enroll' };
  }

  // 2. 등록자 판정
  if (isEnrolled) {
    const claimVal = tokenPayload?.[ADMIN_MFA_CLAIM];
    if (typeof claimVal === 'number' && claimVal === authTime) {
      return { outcome: 'ok' };
    }
    if (configured) {
      return { outcome: 'challenge' };
    }
    return { outcome: 'not_configured' };
  }

  // 3. 미등록자 유예 판정
  const startedAtMs = toMillis(adminData?.mfa_grace_started_at);
  const lastAuthTime =
    typeof adminData?.mfa_grace_last_auth_time === 'number' ? adminData.mfa_grace_last_auth_time : undefined;
  const prevLogins = typeof adminData?.mfa_grace_logins === 'number' ? adminData.mfa_grace_logins : 0;

  // 3-1. 첫 호출 (mfa_grace_started_at 없음)
  if (startedAtMs === null) {
    // ponytail: 비트랜잭션 증가, 과다 계수만 가능(안전측)
    const logins = 1;
    const patch: AdminMfaPatch = {
      mfa_grace_started_at: new Date(nowMs),
      mfa_grace_logins: logins,
      mfa_grace_last_auth_time: authTime,
    };
    return {
      outcome: 'grace',
      patch,
      grace: {
        msLeft: ADMIN_MFA_GRACE_MS,
        loginsLeft: Math.max(0, ADMIN_MFA_GRACE_LOGINS - logins),
      },
    };
  }

  // 3-2. 기존 유예 진행 중: auth_time 변동 여부로 로그인 횟수 카운트
  let logins = prevLogins;
  let patch: AdminMfaPatch | undefined = undefined;

  if (authTime !== lastAuthTime) {
    // ponytail: 비트랜잭션 증가, 과다 계수만 가능(안전측)
    logins = prevLogins + 1;
    patch = {
      mfa_grace_logins: logins,
      mfa_grace_last_auth_time: authTime,
    };
  }

  const elapsed = nowMs - startedAtMs;
  const inTime = elapsed <= ADMIN_MFA_GRACE_MS && elapsed >= 0;
  const inLogins = logins <= ADMIN_MFA_GRACE_LOGINS;

  if (inTime && inLogins) {
    const msLeft = Math.max(0, ADMIN_MFA_GRACE_MS - elapsed);
    const loginsLeft = Math.max(0, ADMIN_MFA_GRACE_LOGINS - logins);
    return {
      outcome: 'grace',
      patch,
      grace: {
        msLeft,
        loginsLeft,
      },
    };
  }

  return {
    outcome: 'enroll',
    patch,
  };
}
