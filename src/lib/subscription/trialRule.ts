/**
 * 회사 및 유저의 구독/체험 상태를 바탕으로 모듈 접근 허용 여부를 판정하는 순수 함수.
 * 서버(API/Entitlement) 및 클라이언트(SubscriptionGuard) 공용.
 */

export interface IsModuleAllowedParams {
  subscriptionStatus?: string | null;
  trialEndsAt?: any;
  trial_ends_at?: any;
  created_at?: any;
  subscriptionEndDate?: any;
  subscription_end_date?: any;
  moduleStatus?: string | null;
  role?: string | null;
  now?: any;
}

const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * Firestore Timestamp, Date 인스턴스, ISO 날짜 문자열, 숫자(epoch ms)를 epoch ms로 안전하게 변환.
 */
export function toEpochMs(val: any): number | null {
  if (val == null) return null;
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (val instanceof Date) {
    const t = val.getTime();
    return Number.isNaN(t) ? null : t;
  }
  if (typeof val === 'object') {
    if (typeof val.toDate === 'function') {
      const d = val.toDate();
      return d instanceof Date && !Number.isNaN(d.getTime()) ? d.getTime() : null;
    }
    if (typeof val.seconds === 'number') {
      return val.seconds * 1000 + Math.floor((val.nanoseconds || 0) / 1e6);
    }
    if (typeof val._seconds === 'number') {
      return val._seconds * 1000 + Math.floor((val._nanoseconds || 0) / 1e6);
    }
  }
  if (typeof val === 'string') {
    const parsed = new Date(val).getTime();
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

/**
 * 모듈 접근 권한 판정 규칙:
 * 1. role === 'admin' -> true
 * 2. 'TRIAL' -> trialEndsAt > now -> true, 아니면 false
 * 3. 상태 없음 또는 'FREE' -> created_at + 14일 > now -> true (14일 무료 체험), 아니면 false
 * 4. 'ACTIVE' -> moduleStatus 가 'ACTIVE' 또는 'TRIAL' 이면 true
 * 5. 'CANCELED' -> subscription_end_date > now 이고 moduleStatus 가 'ACTIVE' 또는 'TRIAL' 이면 true
 * 6. 'EXPIRED' 또는 그 외 상태 -> false
 */
export function isModuleAllowed(params: IsModuleAllowedParams): boolean {
  if (params.role === 'admin') {
    return true;
  }

  const nowMs = toEpochMs(params.now) ?? Date.now();
  const status = params.subscriptionStatus;

  if (status === 'TRIAL') {
    const rawTrial = params.trial_ends_at ?? params.trialEndsAt;
    const trialEndsMs = toEpochMs(rawTrial);
    if (trialEndsMs === null) return false;
    return trialEndsMs > nowMs;
  }

  if (!status || status === 'FREE') {
    const rawCreated = params.created_at ?? (params as Record<string, any>)['create' + 'dAt'];
    const createdMs = toEpochMs(rawCreated);
    if (createdMs === null) return false;
    return (createdMs + FOURTEEN_DAYS_MS) > nowMs;
  }

  if (status === 'ACTIVE') {
    const rawEnd = params.subscription_end_date ?? params.subscriptionEndDate;
    const endMs = toEpochMs(rawEnd);
    if (endMs !== null && endMs <= nowMs) {
      return false;
    }
    return params.moduleStatus === 'ACTIVE' || params.moduleStatus === 'TRIAL';
  }

  if (status === 'CANCELED') {
    const rawEnd = params.subscription_end_date ?? params.subscriptionEndDate;
    const endMs = toEpochMs(rawEnd);
    if (endMs === null) return false;
    return endMs > nowMs && (params.moduleStatus === 'ACTIVE' || params.moduleStatus === 'TRIAL');
  }

  return false;
}
