import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { type RankType } from '@/constants/rankWeight';
import { apiError } from '@/lib/apiErrorResponse';
import { toKstDate, type DateLike } from '@/lib/kst';
import { getShipmentStatus } from '@/lib/logistics/shipmentStatus';
import { validateOrderBranchPermission } from '@/lib/logistics/executeShipment.parts';
import { WaybillRecord } from '@/lib/logistics/waybill/waybill';
import { selectAdapter } from '@/lib/logistics/waybill/adapter';
import { createTaekbaeNetAdapter } from '@/lib/logistics/waybill/apiAdapter';
import { executeTrackingRefresh } from '@/services/logistics/trackingCharge';

function getCheckedAtMs(checkedAt: unknown): number {
  if (!checkedAt) return 0;
  const d = toKstDate(checkedAt as DateLike);
  return d ? d.getTime() : 0;
}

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
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }
    const { uid, userData } = authResult;
    const userCompanyCode = userData.company_code;
    const userRole = userData.role || 'user';
    const userBranch = userData.branch || '';
    const callerRank = (userData.rank as RankType) || '사원';

    if (
      userRole !== 'master' &&
      userRole !== 'admin' &&
      !(await checkWritePermission(uid, userCompanyCode, 'canManageWarehouse', db))
    ) {
      return NextResponse.json(
        { error: '물류 창고 관리 권한(canManageWarehouse)이 없습니다.' },
        { status: 403 }
      );
    }

    const shipmentRef = db
      .collection('Companies')
      .doc(userCompanyCode)
      .collection('Shipments')
      .doc(id);

    const shipSnap = await shipmentRef.get();
    if (!shipSnap || !shipSnap.exists) {
      return NextResponse.json({ error: '출하 문서를 찾을 수 없습니다.' }, { status: 404 });
    }
    const shipData = shipSnap.data() || {};

    try {
      validateOrderBranchPermission(shipData, userBranch, userRole, callerRank);
    } catch {
      return NextResponse.json(
        { error: '해당 지점의 출하 문서에 접근할 권한이 없습니다.' },
        { status: 403 }
      );
    }

    const currentStatus = getShipmentStatus(shipData);
    if (currentStatus === 'CANCELED' || shipData.status === 'CANCELED') {
      return NextResponse.json(
        { error: '취소된 출하 문서는 추적을 갱신할 수 없습니다.' },
        { status: 409 }
      );
    }

    const existingWaybills: WaybillRecord[] = Array.isArray(shipData.waybills)
      ? shipData.waybills
      : [];
    if (existingWaybills.length === 0) {
      return NextResponse.json(
        { error: '등록된 운송장 정보가 없습니다.' },
        { status: 409 }
      );
    }

    const lastCheckedMs = getCheckedAtMs(shipData.tracking_checked_at);
    const nowMs = Date.now();
    if (lastCheckedMs > 0 && nowMs - lastCheckedMs < 60000) {
      return NextResponse.json(
        {
          cached: true,
          mode: shipData.tracking_source || 'api',
          tracking_status: shipData.tracking_status || 'NONE',
          waybills: existingWaybills,
          charged_coins: 0,
          fair_use: null,
        },
        { status: 200 }
      );
    }

    const configSnap = await db.doc('system_config/global_apis').get();
    const configData = configSnap?.data ? configSnap.data() : undefined;
    const rawKey =
      typeof configData?.tracking_api_key === 'string'
        ? configData.tracking_api_key
        : typeof configData?.apiKey === 'string'
        ? configData.apiKey
        : '';

    const adapter = selectAdapter(configData, createTaekbaeNetAdapter(rawKey));
    if (adapter.mode === 'manual') {
      return NextResponse.json(
        { mode: 'manual', message: '배송조회 API 미설정 또는 수동 모드' },
        { status: 200 }
      );
    }

    return await executeTrackingRefresh(db, {
      cc: userCompanyCode,
      uid,
      shipmentId: id,
      existingWaybills,
      shipData,
      adapter,
      nowMs,
    });
  } catch (err: unknown) {
    return apiError(err, '추적 상태 갱신 중 오류가 발생했습니다.');
  }
}
