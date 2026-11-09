import { NextRequest } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { verifyAccessToken } from '@/server/auth/verifyAccessToken';
import { resolveShellProfile } from '@/server/auth/resolveShellProfile';
import { HttpError } from '@/server/http/errors';
import { isCompanyMaster, summarizePermissions } from '@/lib/v2/profilePermissions';
import { isMfaMandatory } from '@/lib/mfaPolicy';
import type { CompanyProfile } from '@/lib/v2/profile';
import type { AuthUser } from '@/server/auth/types';

export function profileNeedsMfa(profile: CompanyProfile): boolean {
  return isMfaMandatory({
    role: isCompanyMaster(profile) ? 'master' : 'staff',
    rank: profile.grade?.name,
  });
}

export interface ResolvedAuth {
  uid?: string;
  userData?: {
    company_code?: string;
    role?: string;
    rank?: string;
    permission_level?: number;
    custom_permissions?: Record<string, any>;
    [key: string]: any;
  };
  error?: string;
  status?: number;
}

export async function resolveAuth(req: NextRequest | Request): Promise<ResolvedAuth> {
  const authHeader = req.headers?.get ? req.headers.get('authorization') : null;
  let authUser: AuthUser | undefined;
  if (authHeader?.startsWith('Bearer ')) {
    try {
      authUser = await verifyAccessToken(authHeader.slice(7).trim());
    } catch {
      // Firebase 토큰·세션은 기존 공용 인증에서 검증한다.
    }
  }

  if (authUser) {
    if (!authUser.id) return { error: 'Unauthorized', status: 401 };
    let profile: CompanyProfile;
    try {
      profile = await resolveShellProfile(authUser.id, req.headers);
    } catch (error) {
      if ((error instanceof HttpError && error.status === 403) ||
          (error as { code?: string })?.code === '42501') {
        return { error: '선택한 회사의 활성 소속이 없습니다.', status: 403 };
      }
      return { error: '소속과 권한을 확인할 수 없습니다. 잠시 후 다시 시도하세요.', status: 503 };
    }

    if (req.method !== 'GET' && profileNeedsMfa(profile) && authUser.payload?.aal !== 'aal2') {
      return { error: 'MFA_REQUIRED', status: 403 };
    }

    const master = isCompanyMaster(profile);
    const branch = profile.branches.find(item => item.id === profile.employee?.branchId)
      ?? (!profile.companyWide ? profile.branches[0] : undefined);
    return { uid: authUser.id, status: 200, userData: {
      uid: authUser.id, company_id: profile.company.id, company_code: profile.company.code,
      role: master ? 'master' : 'staff', rank: profile.grade?.name,
      permission_level: profile.grade?.rank,
      custom_permissions: summarizePermissions(profile),
      user_name: profile.member.name, branch: branch?.name, branch_uid: branch?.id,
      branch_isolation: !profile.companyWide,
      allowed_branch_uids: profile.branches.map(item => item.id),
      moduleAccess: master || profile.seatAssigned ? Object.keys(profile.subscription?.modules ?? {}) : [],
    } };
  }

  try {
    return await verifyUser(req as NextRequest);
  } catch {
    return { error: 'Unauthorized', status: 401 };
  }
}
