import { getAdminDb } from '@/lib/firebase-admin';

export type ModuleId = 'core' | 'finance' | 'sales' | 'production' | 'hr' | 'approval' | 'scm' | 'qms';

export interface EntitlementResult {
  allowed: boolean;
  reason?: string;
}

/**
 * 서버측 모듈 구독 검증. SubscriptionGuard.tsx의 클라이언트 로직과 반드시 동일한 규칙을 유지할 것.
 */
export async function checkModuleEntitlement(
  company_code: string,
  moduleId: ModuleId,
  role?: string
): Promise<EntitlementResult> {
  if (role === 'admin') {
    return { allowed: true };
  }

  const adminDb = getAdminDb();
  const companySnap = await adminDb.collection('Companies').doc(company_code).get();
  if (!companySnap.exists) {
    return { allowed: false, reason: 'Company not found' };
  }

  const companyData = companySnap.data()!;
  const subscriptionStatus = companyData.subscriptionStatus;

  // TRIAL 중이거나 subscriptionStatus 미설정(온보딩 전)이면 전체 허용 — 클라이언트 SubscriptionGuard와 동일 규칙
  if (subscriptionStatus === 'TRIAL' || !subscriptionStatus) {
    return { allowed: true };
  }

  const mod = companyData.activeModules?.[moduleId];
  const status = mod?.status as string | undefined;
  if (status === 'ACTIVE' || status === 'TRIAL') {
    return { allowed: true };
  }

  return { allowed: false, reason: `Module '${moduleId}' is not subscribed` };
}
