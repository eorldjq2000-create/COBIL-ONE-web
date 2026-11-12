import { toast } from 'sonner';
import { resourcePath, v2Fetch, V2Error } from '@/lib/v2/client';
import { toKstDateString } from '@/lib/kst';
import {
  newlyEnabledLinks,
  nextMonthEnd,
  ownedModuleIds,
  PURCHASE_RESULT_KEY,
  type RightsView,
  selectedModuleIds,
} from '@/lib/subscription/modulePurchaseView';
import type { CheckoutConsent } from '@/components/billing/CheckoutConsentBox';

export function canUseV2ModulePurchase(a: {
  serverRights?: RightsView | null;
  selectedModules: Record<string, unknown>;
  consent: CheckoutConsent;
  coupon?: string;
  filteredSeats?: Record<string, number>;
}): boolean {
  if (typeof a.serverRights?.subscription?.id !== 'string') return false;
  if (a.consent.payMethod === 'auto') return false;
  if (a.coupon) return false;
  if (a.filteredSeats) return false;
  const hasAddon = Object.entries(a.selectedModules || {}).some(
    ([k, v]) => k.startsWith('addon_') && Boolean(v),
  );
  return !hasAddon;
}

export async function runV2ModulePurchase(a: {
  serverRights: RightsView;
  selectedModules: Record<string, unknown>;
  idempotencyKey: string;
  attemptKeyRef: { current: string | null };
  requestCardPayment: (paymentId: string, orderName: string, totalAmount: number) => Promise<{ code?: string; message?: string } | null | undefined>;
  t: (k: string) => string;
}): Promise<void> {
  const sub = a.serverRights.subscription!;
  const owned = ownedModuleIds(a.serverRights.modules);
  const modules = selectedModuleIds(a.selectedModules);
  const today = toKstDateString();
  const added = modules.filter((m) => !owned.includes(m));

  const active = sub.status === 'ACTIVE' &&
    typeof sub.startsOn === 'string' &&
    typeof sub.endsOn === 'string' &&
    sub.startsOn <= today &&
    today <= sub.endsOn;

  if (active) {
    if (owned.some((m) => !modules.includes(m))) {
      toast.error(a.t('구독 기간 중에는 모듈·좌석을 줄일 수 없습니다. 만료일 이후 갱신 때 변경해 주세요.'));
      return;
    }
    if (added.length === 0) {
      toast.error(a.t('새로 추가할 모듈을 선택해 주세요.'));
      return;
    }
  }

  let prep: { paymentId: string; amountKrw: string; orderName: string };
  try {
    let planVersionId: string;
    if (typeof sub.planVersionId === 'string') {
      planVersionId = sub.planVersionId;
    } else {
      const row = await v2Fetch<{ plan_version_id?: unknown }>(resourcePath('subscriptions', sub.id as string));
      if (typeof row?.plan_version_id !== 'string') {
        toast.error(a.t('구독 정보를 불러오지 못했습니다.'));
        return;
      }
      planVersionId = row.plan_version_id;
    }
    const body: Record<string, unknown> = active
      ? { planVersionId, seats: 1, startsOn: today, endsOn: sub.endsOn, modules, prorate: true }
      : { planVersionId, seats: 1, startsOn: today, endsOn: nextMonthEnd(today), modules };

    prep = await v2Fetch<{ paymentId: string; amountKrw: string; orderName: string }>('/api/v2/billing/payments/prepare', {
      method: 'POST',
      headers: { 'Idempotency-Key': a.idempotencyKey },
      body: JSON.stringify(body),
    });
  } catch (e) {
    if (e instanceof V2Error && e.status === 409) a.attemptKeyRef.current = null;
    toast.error(e instanceof V2Error && e.message ? e.message : a.t('결제 중 오류가 발생했습니다.'));
    return;
  }

  const amount = Number(prep.amountKrw);
  if (!Number.isSafeInteger(amount) || amount <= 0 || !prep.paymentId) {
    toast.error(a.t('결제 정보를 준비하지 못했습니다.'));
    return;
  }

  const formattedAmount = new Intl.NumberFormat('ko-KR').format(amount);
  const confirmMsg = a.t('이번 결제 금액: {amount}원 (부가세 포함). 진행할까요?').replace('{amount}', formattedAmount);
  if (!window.confirm(confirmMsg)) { a.attemptKeyRef.current = null; return; }

  const res = await a.requestCardPayment(prep.paymentId, prep.orderName, amount);
  if (res == null) return;
  if (res.code != null) {
    toast.error(`결제 실패: ${res.message}`);
    return;
  }

  let out: { status?: string };
  try {
    out = await v2Fetch<{ status?: string }>('/api/v2/billing/payments/verify', {
      method: 'POST',
      body: JSON.stringify({ paymentId: prep.paymentId }),
    });
  } catch {
    toast.error(a.t('결제 확인에 실패했습니다. 잠시 후 새로고침해 주세요.'));
    return;
  }

  if (out.status === 'PAID') {
    a.attemptKeyRef.current = null;
    try {
      window.sessionStorage.setItem(
        PURCHASE_RESULT_KEY,
        JSON.stringify({ modules: added, links: newlyEnabledLinks(owned, modules) }),
      );
    } catch { /* ignore */ }
    toast.success(a.t('결제가 완료되어 모듈이 열렸어요.'));
    setTimeout(() => window.location.reload(), 1500);
  } else if (out.status === 'PENDING') {
    toast.info(a.t('결제를 확인하고 있어요. 잠시 후 새로고침해 주세요.'));
  } else {
    toast.error(a.t('결제가 승인되지 않았습니다.'));
  }
}
