import {
  isMfaMandatory,
  isMfaPendingAllowedPath,
  isMfaMandatoryForPii,
  type MfaPiiPermissionKey,
} from './mfaPolicy';
import {
  fetchPermissionContext,
  evaluateEffectivePermission,
} from '@/utils/permissions/serverPermissions';

export type PiiMfaGateResult =
  | { error: 'MFA_ENROLL_REQUIRED'; status: 403 }
  | { error: string; status: 503 }
  | null;

export interface PiiMfaGateUserData {
  company_code?: string;
  mfa_enabled?: boolean;
  role?: string | null;
  rank?: string | null;
  [key: string]: unknown;
}

export async function piiMfaGate(
  uid: string,
  userData: PiiMfaGateUserData | null | undefined,
  pathname: string | undefined,
  adminDb: FirebaseFirestore.Firestore
): Promise<PiiMfaGateResult> {
  if (
    !userData ||
    userData.mfa_enabled === true ||
    isMfaMandatory(userData) ||
    isMfaPendingAllowedPath(pathname) ||
    !userData.company_code
  ) {
    return null;
  }

  // ponytail: 미등록·비의무 사용자만 요청마다 권한 조회 1회, 등록하면 조회 0.
  try {
    const ctx = await fetchPermissionContext(uid, userData.company_code, adminDb);
    const isPiiMandatory = isMfaMandatoryForPii((key: MfaPiiPermissionKey) => {
      if (key === 'canViewHR' || key === 'canViewFinance') {
        return evaluateEffectivePermission(ctx, key).allowed;
      }
      const custom = (ctx.userData as { custom_permissions?: Record<string, unknown> } | null | undefined)
        ?.custom_permissions;
      return custom?.[key] === true;
    });

    if (isPiiMandatory) {
      return { error: 'MFA_ENROLL_REQUIRED', status: 403 };
    }
    return null;
  } catch (error: unknown) {
    console.error('piiMfaGate permission evaluation error:', error);
    return { error: '일시적 장애입니다. 잠시 후 다시 시도해 주세요.', status: 503 };
  }
}
