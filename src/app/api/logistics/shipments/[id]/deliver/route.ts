import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { type RankType } from '@/constants/rankWeight';
import { apiError } from '@/lib/apiErrorResponse';
import { getShipmentStatus } from '@/lib/logistics/shipmentStatus';
import { err, validateOrderBranchPermission } from '@/lib/logistics/executeShipment.parts';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id || typeof id !== 'string' || !id.trim()) {
      return NextResponse.json({ error: '출하 문서 ID가 필요합니다.' }, { status: 400 });
    }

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

    const shipmentRef = db.collection('Companies').doc(userCompanyCode).collection('Shipments').doc(id);

    const result = await db.runTransaction(async (tx: any) => {
      const shipSnap = await tx.get(shipmentRef);
      if (!shipSnap.exists) {
        throw err('출하 문서를 찾을 수 없습니다.', 404, 'NOT_FOUND');
      }
      const shipData = shipSnap.data() || {};

      // 지점 권한 검사 (출하 문서의 branch_id 기준)
      validateOrderBranchPermission(shipData, userBranch, userRole, callerRank);

      const status = getShipmentStatus(shipData);
      if (status === 'DELIVERED') {
        return { idempotent: true, status: 'DELIVERED' };
      }

      if (['READY', 'CANCELED'].includes(status)) {
        throw err(`현재 상태(${status})에서는 배송 완료 처리를 할 수 없습니다.`, 409, 'INVALID_STATUS');
      }

      if (shipData.return_status === 'FULL') {
        throw err('이미 전량 반품된 출하 건입니다.', 409, 'ALREADY_FULLY_RETURNED');
      }

      if (!['SHIPPED', 'PARTIAL_SHIPPED'].includes(status)) {
        throw err(`배송 완료로 전이할 수 없는 상태입니다: ${status}`, 409, 'INVALID_STATUS');
      }

      const now = new Date();
      const existingHistory = Array.isArray(shipData.status_history) ? shipData.status_history : [];
      const updatedHistory = [...existingHistory, { status: 'DELIVERED', at: now, by: uid }];

      tx.set(
        shipmentRef,
        {
          status: 'DELIVERED',
          delivered_at: now,
          delivered_by: uid,
          status_history: updatedHistory,
        },
        { merge: true }
      );

      return { success: true, status: 'DELIVERED' };
    });

    return NextResponse.json(result);
  } catch (error: any) {
    const s = error?.status ?? error?.statusCode;
    if (typeof s === 'number' && Number.isInteger(s) && s >= 400 && s < 500) {
      return NextResponse.json({ error: error.message || '요청 처리 실패', ...(error?.code ? { code: error.code } : {}) }, { status: s });
    }
    return apiError(error, '배송 완료 처리 중 서버 오류가 발생했습니다.', 500);
  }
}
