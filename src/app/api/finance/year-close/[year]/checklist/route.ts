import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { apiError } from '@/lib/apiErrorResponse';
import { queryYearCloseStatus, parseYearParam } from '@/services/finance/yearClose';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ year: string }> }
) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }

    const { uid, userData } = authResult;
    const cc = userData.company_code as string;
    const role = (userData.role as string) || 'member';

    const entitlement = await checkModuleEntitlement(cc, 'finance', role);
    if (!entitlement.allowed) {
      return NextResponse.json(
        { error: entitlement.reason || '재무 모듈 구독이 필요합니다.' },
        { status: 403 }
      );
    }

    const db = getAdminDb();
    const isPrivileged = role === 'master' || role === 'admin' || Boolean(userData.is_master);
    const canView = isPrivileged || (await checkViewPermission(uid, cc, 'canViewFinance', db, userData));
    if (!canView) {
      return NextResponse.json(
        { error: '재무 조회 권한이 없습니다 (canViewFinance).' },
        { status: 403 }
      );
    }

    const { year: yearParam } = await context.params;
    let year: number;
    try {
      year = parseYearParam(yearParam);
    } catch {
      return NextResponse.json(
        { error: '유효한 회계연도(YYYY)가 필요합니다.' },
        { status: 400 }
      );
    }

    const result = await queryYearCloseStatus(db, cc, year);
    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err: unknown) {
    return apiError(err);
  }
}
