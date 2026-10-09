import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { apiError } from '@/lib/apiErrorResponse';
import { getDispatchBoard } from '@/services/logistics/dispatchBoard';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const { uid, userData } = authResult;
    const cc = userData.company_code;

    const canView = await checkViewPermission(uid, cc, 'canViewWarehouse', db, userData);
    if (!canView) {
      return NextResponse.json({ error: '창고 조회 권한(canViewWarehouse)이 없습니다.' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const date = searchParams.get('date');
    const branches = searchParams.get('branches');

    const result = await getDispatchBoard(db, cc, { date, branches }, { uid, userData });
    return NextResponse.json(result);
  } catch (caught: any) {
    const s = caught?.status ?? caught?.statusCode;
    if (typeof s === 'number' && Number.isInteger(s) && s >= 400 && s < 500) {
      return NextResponse.json(
        { error: caught?.message || '요청 처리 실패', ...(caught?.code ? { code: caught.code } : {}) },
        { status: s }
      );
    }
    return apiError(caught, '배차 보드 조회 중 서버 오류가 발생했습니다.', 500);
  }
}
