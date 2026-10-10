import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { type RankType } from '@/constants/rankWeight';
import { getPostingMode } from '@/lib/finance/postingMode';
import { executeShipment } from '@/lib/logistics/executeShipment';
import { getCarrier, getShipmentStatus, getTracking } from '@/lib/logistics/shipmentStatus';
import { assertConfirmHashMatch, confirmRequestHash } from '@/lib/logistics/shipmentIdempotency';
import { normalizeLotLines } from '@/lib/inventory/lots/lotDto';
import { LotGuardError } from '@/lib/inventory/lots/lotGuard';

const ALLOWED_LOT_KEYS = new Set(['lot_ack_unassigned', 'lot_override_reason', 'lots_override']);

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const { uid, userData } = authResult;
    const { company_code: userCompanyCode, role: userRole = 'user', branch: userBranch = '' } = userData;

    if (userRole !== 'master' && userRole !== 'admin' && !(await checkWritePermission(uid, userCompanyCode, 'canManageWarehouse', db))) {
      return NextResponse.json({ error: '물류 창고 관리 권한(canManageWarehouse)이 없습니다.' }, { status: 403 });
    }

    const { id } = await context.params;
    if (!id || typeof id !== 'string' || !id.trim()) {
      return NextResponse.json({ error: '출하 문서 ID가 필요합니다.' }, { status: 400 });
    }

    let parsedBody: any = {};
    try {
      const text = await req.text();
      if (text && text.trim()) {
        parsedBody = JSON.parse(text);
      }
    } catch {
      return NextResponse.json({ error: '잘못된 JSON 형식입니다.', code: 'INVALID_JSON' }, { status: 400 });
    }
    if (typeof parsedBody !== 'object' || parsedBody === null || Array.isArray(parsedBody)) {
      return NextResponse.json({ error: '본문은 객체 형식이어야 합니다.', code: 'INVALID_JSON' }, { status: 400 });
    }

    for (const key of Object.keys(parsedBody)) {
      if (!ALLOWED_LOT_KEYS.has(key)) {
        return NextResponse.json({ error: `알 수 없는 필드입니다: ${key}`, code: 'LOT_UNKNOWN_FIELD' }, { status: 400 });
      }
    }
    if (parsedBody.lots_override !== undefined && !Array.isArray(parsedBody.lots_override)) {
      return NextResponse.json({ error: 'lots_override는 배열이어야 합니다.', code: 'LOT_INPUT_INVALID' }, { status: 400 });
    }

    const shipmentRef = db.collection('Companies').doc(userCompanyCode).collection('Shipments').doc(id);
    const shipSnap = await shipmentRef.get();
    if (!shipSnap.exists) {
      return NextResponse.json({ error: '출하 문서를 찾을 수 없습니다.' }, { status: 404 });
    }

    const shipData = shipSnap.data() || {};
    const lines = shipData.lines;

    const overrideMap = new Map<string, any>();
    if (Array.isArray(parsedBody.lots_override)) {
      for (const ov of parsedBody.lots_override) {
        if (!ov || typeof ov !== 'object' || typeof ov.item_key !== 'string') {
          return NextResponse.json({ error: 'lots_override 항목이 올바르지 않습니다.', code: 'LOT_INPUT_INVALID' }, { status: 400 });
        }
        overrideMap.set(ov.item_key, ov.lots);
      }
    }

    const baseLines: any[] = Array.isArray(lines) ? lines : [];
    const mergedLines = baseLines.map((l: any) => {
      const itemKey = l.item_key;
      return itemKey && overrideMap.has(itemKey) ? { ...l, lots: overrideMap.get(itemKey) } : { ...l };
    });

    const normalizedLot = normalizeLotLines({
      lines: mergedLines,
      ...(parsedBody.lot_ack_unassigned !== undefined ? { lot_ack_unassigned: parsedBody.lot_ack_unassigned } : {}),
      ...(parsedBody.lot_override_reason !== undefined ? { lot_override_reason: parsedBody.lot_override_reason } : {}),
    });

    const normalizedBodyForHash: any = {};
    if (normalizedLot.lot_ack_unassigned !== undefined) {
      normalizedBodyForHash.lot_ack_unassigned = normalizedLot.lot_ack_unassigned;
    }
    if (normalizedLot.lot_override_reason !== undefined) {
      normalizedBodyForHash.lot_override_reason = normalizedLot.lot_override_reason;
    }
    if (Array.isArray(parsedBody.lots_override) && parsedBody.lots_override.length > 0) {
      normalizedBodyForHash.lots_override = parsedBody.lots_override
        .map((ov: any) => ({
          item_key: String(ov.item_key).trim(),
          lots: Array.isArray(ov.lots)
            ? [...ov.lots].map((l: any) => ({ lot_id: String(l.lot_id).trim(), qty: Number(l.qty) })).sort((a, b) => a.lot_id.localeCompare(b.lot_id))
            : [],
        }))
        .sort((a: any, b: any) => a.item_key.localeCompare(b.item_key));
    }

    const reqHash = confirmRequestHash(id, normalizedBodyForHash);
    const currentStatus = getShipmentStatus(shipData);

    if (['SHIPPED', 'PARTIAL_SHIPPED', 'DELIVERED'].includes(currentStatus)) {
      assertConfirmHashMatch(shipData.request_hash, reqHash, id);
      return NextResponse.json({
        success: true,
        shipmentId: id,
        shipmentNo: shipData.shipment_no || '',
        idempotent: true,
      });
    }
    if (currentStatus === 'CANCELED' || currentStatus === 'CANCELLED') {
      return NextResponse.json({ error: '취소된 출하 지시는 확정할 수 없습니다.', code: 'SHIPMENT_CANCELED' }, { status: 409 });
    }
    if (currentStatus !== 'READY') {
      return NextResponse.json({ error: '출하 확정할 수 없는 상태입니다.', code: 'INVALID_STATUS' }, { status: 409 });
    }
    if (!Array.isArray(lines) || lines.length === 0) {
      return NextResponse.json({
        code: 'LEGACY_READY_NO_LINES',
        message: '품목 정보가 없는 옛 출하 지시입니다. 출하 지시를 새로 만들어 주세요.',
        error: '품목 정보가 없는 옛 출하 지시입니다. 출하 지시를 새로 만들어 주세요.',
      }, { status: 409 });
    }
    const warehouseId = shipData.warehouse_id;
    if (!warehouseId || typeof warehouseId !== 'string' || !warehouseId.trim()) {
      return NextResponse.json({ error: '출하 문서에 창고 정보가 없습니다.' }, { status: 400 });
    }

    const whSnap = await db.collection('Companies').doc(userCompanyCode).collection('Inventory_Lists').doc(warehouseId).get();
    if (!whSnap.exists || whSnap.data()?.is_deleted === true) {
      return NextResponse.json({ error: '지정된 출고 창고가 존재하지 않거나 삭제된 창고입니다.' }, { status: 400 });
    }

    const salesOrderId = shipData.sales_order_id;
    if (!salesOrderId || typeof salesOrderId !== 'string' || !salesOrderId.trim()) {
      return NextResponse.json({ error: '출하 문서에 수주 정보가 없습니다.' }, { status: 400 });
    }

    let financeOn = false;
    try {
      const mod = await import('@/lib/moduleEntitlement');
      financeOn = Boolean((await mod.checkModuleEntitlement(userCompanyCode, 'finance', userRole))?.allowed);
    } catch {}
    const postingMode = financeOn ? await getPostingMode(db, userCompanyCode) : null;
    const salesOrderRef = db.collection('Companies').doc(userCompanyCode).collection('SalesOrders').doc(salesOrderId);

    const txResult = await executeShipment(db, {
      company_code: userCompanyCode,
      salesOrderId,
      warehouseId,
      lines: mergedLines,
      requestHash: reqHash,
      shipmentRef,
      existingShipmentRef: shipmentRef,
      salesOrderRef,
      shipmentNo: shipData.shipment_no || '',
      uid,
      userRole,
      userBranch,
      callerRank: (userData.rank as RankType) || '사원',
      userName: userData.user_name || '담당자',
      trackingNumber: getTracking(shipData),
      carrierName: getCarrier(shipData),
      memo: shipData.memo,
      clientName: shipData.client_name,
      financeOn,
      postingMode,
      lot: {
        lines: mergedLines,
        ...(normalizedLot.lot_ack_unassigned !== undefined ? { lot_ack_unassigned: normalizedLot.lot_ack_unassigned } : {}),
        ...(normalizedLot.lot_override_reason !== undefined ? { lot_override_reason: normalizedLot.lot_override_reason } : {}),
      },
    });
    return NextResponse.json({ success: true, ...txResult });
  } catch (caught: any) {
    if (caught instanceof LotGuardError || caught?.name === 'LotGuardError' || (typeof caught?.code === 'string' && caught.code.startsWith('LOT_'))) {
      return apiError(caught);
    }
    const s = caught?.status ?? caught?.statusCode;
    if (typeof s === 'number' && Number.isInteger(s) && s >= 400 && s < 500) {
      return NextResponse.json({
        error: caught?.message || '요청 처리 실패',
        message: caught?.message,
        ...(caught?.code ? { code: caught.code } : {}),
      }, { status: s });
    }
    return apiError(caught, '출하 처리 중 서버 오류가 발생했습니다.', 500);
  }
}
