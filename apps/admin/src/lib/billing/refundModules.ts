import { cancelPaymentV2, getPaymentInfoV2 } from '@/lib/portone';

export const ALLOWED_MODULE_IDS = [
  'core',
  'scm',
  'production',
  'sales',
  'finance',
  'hr',
  'approval',
  'qms',
] as const;

export type ModuleId = (typeof ALLOWED_MODULE_IDS)[number];

export interface ModuleRevocationPlan {
  revokedModules: string[];
  remainingActiveCount: number;
  expireSubscription: boolean;
}

/**
 * 결제 및 PendingPayments 데이터로부터 환불 대상 모듈 목록을 결정합니다.
 * 1. payment.purchased_modules (배열) 우선
 * 2. pending.selectedModules 의 참인 키 (허용 id 필터링)
 * 3. 둘 다 없으면 null (옛 정원제 결제 등)
 */
export function resolveRefundModules(
  payment?: { purchased_modules?: any; [key: string]: any } | null,
  pending?: { selectedModules?: any; [key: string]: any } | null
): string[] | null {
  if (Array.isArray(payment?.purchased_modules) && payment.purchased_modules.length > 0) {
    const valid = payment.purchased_modules.filter(
      (m: any) => typeof m === 'string' && (ALLOWED_MODULE_IDS as readonly string[]).includes(m)
    );
    if (valid.length > 0) return Array.from(new Set(valid));
  }

  if (
    pending?.selectedModules &&
    typeof pending.selectedModules === 'object' &&
    !Array.isArray(pending.selectedModules)
  ) {
    const valid = Object.keys(pending.selectedModules).filter(
      (key) =>
        Boolean(pending.selectedModules[key]) &&
        (ALLOWED_MODULE_IDS as readonly string[]).includes(key)
    );
    if (valid.length > 0) return Array.from(new Set(valid));
  }

  return null;
}

/**
 * activeModules 상태와 환불 대상 모듈을 기반으로 모듈 회수 계획을 수립합니다.
 * - core 모듈이 포함되면 core가 필수 기반 모듈이므로 전체 회수 (expireSubscription: true)
 * - 아니면 해당 모듈들만 회수
 * - 남는 ACTIVE/TRIAL 모듈이 0개이면 expireSubscription: true
 */
export function planModuleRevocation(
  activeModules: Record<string, any> | null | undefined,
  refundModules: string[]
): ModuleRevocationPlan {
  const activeEntries = Object.entries(activeModules || {});
  const activeKeys = activeEntries
    .filter(([_, mod]) => mod?.status === 'ACTIVE' || mod?.status === 'TRIAL')
    .map(([key]) => key);

  const hasCore = refundModules.includes('core');
  if (hasCore) {
    return {
      revokedModules: Array.from(new Set([...refundModules, ...activeKeys])),
      remainingActiveCount: 0,
      expireSubscription: true,
    };
  }

  const revokedModules = Array.from(new Set(refundModules));
  const remainingActive = activeKeys.filter((key) => !revokedModules.includes(key));

  return {
    revokedModules,
    remainingActiveCount: remainingActive.length,
    expireSubscription: remainingActive.length === 0,
  };
}

/**
 * 모듈 환불이 이미 완결(모든 모듈 REFUNDED 및 필요 시 만료)되었는지 여부를 확인합니다.
 */
export function isModuleRefundAlreadyProcessed(
  plan: ModuleRevocationPlan,
  companyActiveMods: Record<string, any>,
  userActiveMods: Record<string, any>,
  userHasMods: boolean,
  isUserExpired: boolean,
  isCompanyExpired: boolean
): boolean {
  const allCompanyRefunded = plan.revokedModules.every((m) => companyActiveMods[m]?.status === 'REFUNDED');
  const allUserRefunded = !userHasMods || plan.revokedModules.every((m) => userActiveMods[m]?.status === 'REFUNDED');
  const subStatusOk = !plan.expireSubscription || (isUserExpired && isCompanyExpired);
  return allCompanyRefunded && allUserRefunded && subStatusOk;
}

/**
 * Firestore update용 필드 맵 생성 헬퍼
 */
export function buildModuleRefundUpdates(
  revokedModules: string[],
  paymentId: string,
  serverTimestamp: any,
  expireSubscription: boolean
): Record<string, any> {
  const updates: Record<string, any> = { updated_at: serverTimestamp };
  for (const mod of revokedModules) {
    updates[`activeModules.${mod}.status`] = 'REFUNDED';
    updates[`activeModules.${mod}.refunded_at`] = serverTimestamp;
    updates[`activeModules.${mod}.refund_payment_id`] = paymentId;
  }
  if (expireSubscription) updates.subscriptionStatus = 'EXPIRED';
  return updates;
}

/**
 * PortOne PG 취소 및 PG_REQUESTED 복구 실행
 */
export async function cancelPortOneWithRecovery(
  paymentId: string,
  isRetry: boolean
): Promise<{ cancelledAt: string | null; cancellationId: string | null }> {
  if (isRetry) {
    const paymentInfo = await getPaymentInfoV2(paymentId);
    const isCancelled =
      paymentInfo.status === 'CANCELLED' ||
      (Array.isArray(paymentInfo.cancellations) && paymentInfo.cancellations.length > 0);
    if (isCancelled) {
      return {
        cancellationId: paymentInfo.cancellations?.[0]?.id || null,
        cancelledAt: paymentInfo.cancelledAt || paymentInfo.cancellations?.[0]?.cancelledAt || new Date().toISOString(),
      };
    }
  }
  const cancelRes = await cancelPaymentV2(paymentId, 'Admin manual refund');
  return {
    cancellationId: cancelRes?.cancellation?.id || null,
    cancelledAt: cancelRes?.cancellation?.cancelledAt || new Date().toISOString(),
  };
}
