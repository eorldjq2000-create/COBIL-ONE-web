import { RankWeight, type RankType } from '@/constants/rankWeight';
import { parseReasonCode } from '@/lib/inventory/reasonCodes';

export interface UserRankData {
  role?: string | null;
  rank?: string | null;
}

export class NegativeOverrideForbiddenError extends Error {
  readonly status = 403;
  readonly code = 'NEGATIVE_OVERRIDE_FORBIDDEN';
  constructor(message = '마이너스 재고 예외 권한이 없습니다.') {
    super(message);
    this.name = 'NegativeOverrideForbiddenError';
  }
}

export class ReasonRequiredError extends Error {
  readonly status = 400;
  readonly code = 'REASON_REQUIRED';
  constructor(message = '마이너스 재고 처리 시 유효한 사유 코드가 필수입니다.') {
    super(message);
    this.name = 'ReasonRequiredError';
  }
}

export function canOverrideNegativeStock(userData?: UserRankData | null): boolean {
  if (!userData) return false;
  if (userData.role === 'master') return true;
  if (userData.rank && userData.rank in RankWeight) {
    return (RankWeight[userData.rank as RankType] ?? 0) >= 80;
  }
  return false;
}

export function isValidOverrideReason(code: unknown): boolean {
  const parsed = parseReasonCode(code);
  return parsed !== null && parsed !== 'INVALID';
}

export function checkNegativeStockOverride(
  allowNegative: unknown,
  userData: UserRankData | null | undefined,
  reasonCode: unknown
): boolean {
  if (allowNegative !== true) {
    return false;
  }
  if (!canOverrideNegativeStock(userData)) {
    throw new NegativeOverrideForbiddenError();
  }
  if (!isValidOverrideReason(reasonCode)) {
    throw new ReasonRequiredError();
  }
  return true;
}
