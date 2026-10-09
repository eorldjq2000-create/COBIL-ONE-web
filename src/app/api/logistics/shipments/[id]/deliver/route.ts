import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { type RankType } from '@/constants/rankWeight';
import { apiError } from '@/lib/apiErrorResponse';
import { deliverShipmentInTx } from '@/lib/logistics/deliverShipment';
import { requireWarehouseWrite } from '@/lib/dispatch/requireWarehouseWrite';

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

    const permError = await requireWarehouseWrite(authResult, db);
    if (permError) return permError;

    const { uid, userData } = authResult;
    const userCompanyCode = userData.company_code;
    const userRole = userData.role || 'user';
    const userBranch = userData.branch || '';
    const callerRank = (userData.rank as RankType) || '사원';

    const result = await db.runTransaction(async (tx: any) => {
      return deliverShipmentInTx(tx, db, userCompanyCode, id, {
        actor: { uid, role: userRole, branch: userBranch, rank: callerRank },
        uid,
        userRole,
        userBranch,
        callerRank,
      });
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
