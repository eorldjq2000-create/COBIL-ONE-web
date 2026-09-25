import { getAdminDb } from '@/lib/firebase-admin';
import { isModuleAllowed } from '@/lib/subscription/trialRule';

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
  const mod = companyData.activeModules?.[moduleId];
  const moduleStatus = mod?.status as string | undefined;

  const allowed = isModuleAllowed({
    subscriptionStatus: companyData.subscriptionStatus,
    trial_ends_at: companyData.trial_ends_at ?? companyData.trialEndsAt,
    created_at: companyData.created_at,
    subscription_end_date: companyData.subscription_end_date ?? companyData.subscriptionEndDate,
    moduleStatus,
    role,
  });

  if (allowed) {
    return { allowed: true };
  }

  return { allowed: false, reason: `Module '${moduleId}' is not subscribed` };
}
