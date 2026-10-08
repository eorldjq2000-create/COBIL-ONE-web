import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { type RankType } from '@/constants/rankWeight';
import { apiError } from '@/lib/apiErrorResponse';
import { buildPickingPreview } from '@/lib/logistics/pickingPreview';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const { uid, userData } = authResult;
    const userCompanyCode = userData.company_code;
    const userRole = userData.role || 'user';
    const userBranch = userData.branch || '';
    const callerRank = (userData.rank as RankType) || '사원';

    if (userRole !== 'master' && userRole !== 'admin' && !(await checkWritePermission(uid, userCompanyCode, 'canManageWarehouse', db))) {
      return NextResponse.json({ error: '물류 창고 관리 권한(canManageWarehouse)이 없습니다.' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const warehouseId = searchParams.get('warehouseId');
    const salesOrderId = searchParams.get('salesOrderId');

    if (!warehouseId || typeof warehouseId !== 'string' || !warehouseId.trim()) {
      return NextResponse.json({ error: '출고 창고 지정(warehouseId)은 필수입니다.' }, { status: 400 });
    }

    if (!salesOrderId || typeof salesOrderId !== 'string' || !salesOrderId.trim()) {
      return NextResponse.json({ error: '수주 건 ID(salesOrderId)가 필요합니다.' }, { status: 400 });
    }

    const rows = await buildPickingPreview(db, userCompanyCode, {
      salesOrderId: salesOrderId.trim(),
      warehouseId: warehouseId.trim(),
      userBranch,
      userRole,
      callerRank,
    });

    return NextResponse.json({ success: true, rows });
  } catch (error: any) {
    const s = error?.status ?? error?.statusCode;
    if (typeof s === 'number' && Number.isInteger(s) && s >= 400 && s < 500) {
      return NextResponse.json({ error: error.message || '요청 처리 실패', ...(error?.code ? { code: error.code } : {}) }, { status: s });
    }
    return apiError(error, '피킹 위치 미리보기 조회 중 서버 오류가 발생했습니다.', 500);
  }
}
