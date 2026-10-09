import { NextRequest, NextResponse } from 'next/server';
import { authorizePriceList } from '@/app/api/sales/price-list/_auth';
import { getAdminDb } from '@/lib/firebase-admin';
import type { AppUserData } from '@/lib/api-auth';

export interface PortalAdminAuth {
  uid: string;
  company_code: string;
  userData: AppUserData;
}

/**
 * 포털 관리 API 공통 인증 헬퍼 (§4 공통, F1-8, F2-8)
 * 대표·관리자 또는 (영업 쓰기 ∧ 수주 승인) 권한 요구.
 * 거부 시 403 PORTAL_ADMIN_FORBIDDEN.
 */
export async function authorizePortalAdmin(
  req: NextRequest
): Promise<PortalAdminAuth | NextResponse> {
  const authRes = await authorizePriceList(req, 'W');
  if (authRes instanceof NextResponse) {
    if (authRes.status === 403) {
      const data = await authRes.clone().json().catch(() => null);
      if (data?.code === 'PRICE_LIST_FORBIDDEN' || data?.error === 'PRICE_LIST_FORBIDDEN') {
        return NextResponse.json(
          { error: 'PORTAL_ADMIN_FORBIDDEN', code: 'PORTAL_ADMIN_FORBIDDEN' },
          { status: 403 }
        );
      }
    }
    return authRes;
  }

  const db = getAdminDb();
  const userSnap = await db.collection('Users').doc(authRes.uid).get();
  const userData = (userSnap.exists ? userSnap.data() : {}) as AppUserData;
  userData.uid = authRes.uid;
  userData.company_code = authRes.company_code;

  return {
    uid: authRes.uid,
    company_code: authRes.company_code,
    userData,
  };
}
