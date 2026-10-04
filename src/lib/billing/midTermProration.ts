import { computeSubscriptionTotal, normalizeCredits, SubscriptionPricingModule } from './subscriptionPricing';
import { isSameModuleConfig } from './renewalEndDate';
import { getSeatPriceKey, MODULE_IDS, type ModuleId } from './seatPolicy';

export function computeMidTermCharge(params: {
  companyData: Record<string, unknown> | null | undefined;
  selectedModules: Record<string, unknown>;
  extraSeats: Record<string, unknown>;
  modules: SubscriptionPricingModule[];
  allowed: Set<string>;
  newSeatAmount: number;
  pricingConfig: Record<string, unknown>;
  now: number;
}): { midTerm: false } | { midTerm: true; amount: number; endDate: Date; proratedFromMonthly: number } | { midTerm: true; error: 'MIDTERM_DOWNGRADE' } {
  const { companyData, selectedModules, extraSeats, modules, allowed, newSeatAmount, pricingConfig, now } = params;

  if (!companyData || companyData.subscriptionStatus !== 'ACTIVE') {
    return { midTerm: false };
  }

  const end = companyData.subscription_end_date as any;
  const endDateMs = end && typeof end.toDate === 'function' ? end.toDate().getTime() : (end ? new Date(end).getTime() : 0);

  if (Number.isNaN(endDateMs)) {
    return { midTerm: false };
  }

  const remainingMs = endDateMs - now;
  if (remainingMs < 24 * 60 * 60 * 1000) {
    return { midTerm: false };
  }

  if (isSameModuleConfig(companyData, selectedModules, extraSeats)) {
    return { midTerm: false };
  }

  // 카탈로그(판매 모듈 목록) 안의 모듈만 비교한다 — 카탈로그 밖 키는 무시.
  const activeMods = (companyData.activeModules || {}) as Record<string, any>;
  const moduleSeats = (companyData.moduleSeats || {}) as Record<string, any>;
  const toExtra = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
  const oldSelectedMods: Record<string, boolean> = {};
  let oldSeatAmount = 0;
  let downgrade = false;
  let upgrade = false;

  for (const { id } of modules) {
    const wasActive = activeMods[id]?.status === 'ACTIVE';
    const nowSelected = Boolean((selectedModules as Record<string, unknown>)[id]);
    const oldExtra = wasActive ? toExtra(moduleSeats[id]?.extra) : 0;
    const newExtra = nowSelected ? toExtra((extraSeats as Record<string, unknown>)[id]) : 0;
    if (wasActive && !nowSelected) downgrade = true;
    if (wasActive && nowSelected && newExtra < oldExtra) downgrade = true;
    if (!wasActive && nowSelected) upgrade = true;
    if (wasActive && nowSelected && newExtra > oldExtra) upgrade = true;
    if (!wasActive) continue;
    oldSelectedMods[id] = true;
    // 기존 좌석도 저장된 옛 단가가 아니라 현재 단가로 — 신규 좌석(newSeatAmount)과 같은 기준.
    const pKey = (MODULE_IDS as readonly string[]).includes(id) ? getSeatPriceKey(id as ModuleId) : null;
    const unitPrice = pKey && typeof pricingConfig[pKey] === 'number' ? (pricingConfig[pKey] as number) : 0;
    oldSeatAmount += oldExtra * unitPrice;
  }

  if (downgrade) {
    return { midTerm: true, error: 'MIDTERM_DOWNGRADE' };
  }
  if (!upgrade) {
    return { midTerm: false };
  }

  const oldTotal = computeSubscriptionTotal(modules, oldSelectedMods, 0, allowed, oldSeatAmount);
  const oldMonthlyPrice = oldTotal.discountedPrice + oldSeatAmount;

  const newTotal = computeSubscriptionTotal(modules, selectedModules as Record<string, boolean>, 0, allowed, newSeatAmount);
  const newMonthlyPrice = newTotal.discountedPrice + newSeatAmount;

  const delta = newMonthlyPrice - oldMonthlyPrice;

  // 비율 상한 없음: 조기갱신으로 잔여가 30일을 넘으면 그만큼 더 받는다.
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
  const ratio = remainingMs / thirtyDaysMs;
  const amount = Math.max(100, Math.floor((ratio * Math.max(delta, 0)) / 10) * 10);

  return { midTerm: true, amount, endDate: new Date(endDateMs), proratedFromMonthly: newMonthlyPrice };
}

export function resolvePendingEndDate(pendingData: Record<string, any> | null | undefined, now: number): Date | null {
  if (!pendingData || pendingData.mid_term !== true || !pendingData.mid_term_end_date) {
    return null;
  }
  const d = new Date(pendingData.mid_term_end_date);
  if (isNaN(d.getTime()) || d.getTime() <= now) {
    return null;
  }
  return d;
}

// 만료일 이후에 처리된 mid_term 결제는 일반 분기(오늘+1개월)로 새지 않게 막는다.
export function midTermGuard(
  pendingData: Record<string, any> | null | undefined,
  now: number,
): { kind: 'none' } | { kind: 'keep'; endDate: Date } | { kind: 'expired' } {
  if (pendingData?.mid_term !== true) return { kind: 'none' };
  const endDate = resolvePendingEndDate(pendingData, now);
  return endDate ? { kind: 'keep', endDate } : { kind: 'expired' };
}

// 카드 결제분 크레딧 차감: remainingCredits 가 있으면 그 값, 없으면 트랜잭션에서 읽은 잔액 − credits_applied.
export function creditsAfterCardPayment(
  companyData: Record<string, unknown>,
  pendingData: Record<string, unknown>,
): number | undefined {
  if (pendingData.remainingCredits !== undefined) return Number(pendingData.remainingCredits);
  const applied = Number(pendingData.credits_applied);
  if (!Number.isFinite(applied) || applied <= 0) return undefined;
  return Math.max(0, normalizeCredits(companyData.serviceCredits) - applied);
}
