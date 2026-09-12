/**
 * 구독 결제 산식 및 크레딧 정규화 순수 함수 모듈
 * React, Firebase 의존성 0 (클라이언트와 서버 양쪽에서 직접 import)
 */

export interface SubscriptionPricingModule {
  id: string;
  price: number;
  required?: boolean;
}

export type SubscriptionInvalidReason =
  | 'INVALID_SELECTION'
  | 'INVALID_PRICE'
  | 'AMOUNT_OVERFLOW'
  | 'INVALID_DISCOUNTED'
  | 'INVALID_CREDITS';

export interface SubscriptionTotalResult {
  appliedCredits: number;
  creditsApplied: number;
  basePrice: number;
  discountAmount: number;
  discountRate: number;
  discountedPrice: number;
  finalPrice: number;
  invalidModules: string[];
  invalid: boolean;
  invalidReason?: SubscriptionInvalidReason | string;
}

/**
 * 서비스 크레딧 정규화
 * 유효한 숫자 및 숫자 형식 문자열(Math.floor 적용)만 인정하며, 그 외는 0 반환
 */
export function normalizeCredits(raw: unknown): number {
  const n = typeof raw === 'string' ? Number(raw.trim()) : raw;
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n);
}

function makeInvalidResult(
  reason: SubscriptionInvalidReason | string,
  invalidModules: string[] = []
): SubscriptionTotalResult {
  return {
    appliedCredits: 0,
    creditsApplied: 0,
    basePrice: 0,
    discountAmount: 0,
    discountRate: 0,
    discountedPrice: 0,
    finalPrice: 0,
    invalidModules,
    invalid: true,
    invalidReason: reason,
  };
}

/**
 * 구독 모듈 결제 금액 계산
 * - 어떤 입력에도 throw 하지 않고 결과 객체(invalid, invalidReason)로 반환
 * - Object.keys + Set 기반 허용목록 검사로 상속 및 프로토타입 키 차단
 * - Number.isFinite 기반 유한수 검증
 * - 선택 모듈별 할인율(3개 이상 10%, 6개 이상 25%) 적용
 * - normalizeCredits를 거친 크레딧 차감 반영
 */
export function computeSubscriptionTotal(
  modules: SubscriptionPricingModule[],
  selectedModules: Record<string, boolean>,
  rawCredits?: unknown,
  allowedKeys?: Set<string> | Iterable<string>
): SubscriptionTotalResult {
  if (!selectedModules || typeof selectedModules !== 'object' || Array.isArray(selectedModules)) {
    return makeInvalidResult('INVALID_SELECTION');
  }

  const safeModules = Array.isArray(modules) ? modules : [];

  const isIterable =
    allowedKeys &&
    typeof (allowedKeys as any)[Symbol.iterator] === 'function';

  const allowedSet = isIterable
    ? (allowedKeys instanceof Set ? allowedKeys : new Set(allowedKeys))
    : new Set(safeModules.map((m) => m?.id));

  const invalidModules: string[] = [];
  // 상속 키 / 프로토타입 오염 방지를 위해 Object.keys로 own property만 검사
  for (const k of Object.keys(selectedModules)) {
    if (!allowedSet.has(k)) {
      invalidModules.push(k);
    }
  }

  let basePrice = 0;
  let optionalCount = 0;

  for (const module of safeModules) {
    if (!module || !(Object.prototype.hasOwnProperty.call(selectedModules, module.id) && selectedModules[module.id])) {
      continue;
    }
    if (typeof module.price !== 'number' || !Number.isFinite(module.price) || module.price < 0) {
      return makeInvalidResult('INVALID_PRICE', invalidModules);
    }
    basePrice += module.price;
    if (!module.required) {
      optionalCount++;
    }
  }

  if (!Number.isFinite(basePrice) || basePrice < 0) {
    return makeInvalidResult('AMOUNT_OVERFLOW', invalidModules);
  }

  const discountRate = optionalCount >= 6 ? 0.25 : optionalCount >= 3 ? 0.1 : 0;
  const discountAmount = Math.floor(basePrice * discountRate);
  const discountedPrice = basePrice - discountAmount;

  if (!Number.isFinite(discountedPrice) || discountedPrice < 0) {
    return makeInvalidResult('INVALID_DISCOUNTED', invalidModules);
  }

  const serviceCredits = normalizeCredits(rawCredits);
  const appliedCredits = Math.min(serviceCredits, discountedPrice);
  const finalPrice = discountedPrice - appliedCredits;

  if (!Number.isFinite(finalPrice) || finalPrice < 0) {
    return makeInvalidResult('INVALID_CREDITS', invalidModules);
  }

  return {
    appliedCredits,
    creditsApplied: appliedCredits,
    basePrice,
    discountAmount,
    discountRate,
    discountedPrice,
    finalPrice,
    invalidModules,
    invalid: false,
  };
}
