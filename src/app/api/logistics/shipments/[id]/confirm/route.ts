import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { type RankType } from '@/constants/rankWeight';
import { getPostingMode } from '@/lib/finance/postingMode';
import { executeShipment } from '@/lib/logistics/executeShipment';
import { getCarrier, getShipmentStatus, getTracking } from '@/lib/logistics/shipmentStatus';
import { assertConfirmHashMatch } from '@/lib/logistics/shipmentIdempotency';
import { LotGuardError } from '@/lib/inventory/lots/lotGuard';
import { validateAndApplyShipmentSerialsInTx, ShipmentSerialError } from '@/services/inventory/serials/shipmentSerials';
import { parseConfirmLotBody } from './confirmLotBody';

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
    const userCompanyCode = userData.company_code;
    const userRole = userData.role || 'user';
    const userBranch = userData.branch || '';

    if (userRole !== 'master' && userRole !== 'admin' && !(await checkWritePermission(uid, userCompanyCode, 'canManageWarehouse', db))) {
      return NextResponse.json({ error: '물류 창고 관리 권한(canManageWarehouse)이 없습니다.' }, { status: 403 });
    }

    const { id } = await context.params;
    if (!id || typeof id !== 'string' || !id.trim()) {
      return NextResponse.json({ error: '출하 문서 ID가 필요합니다.' }, { status: 400 });
    }

    const shipmentRef = db.collection('Companies').doc(userCompanyCode).collection('Shipments').doc(id);
    const shipSnap = await shipmentRef.get();
    if (!shipSnap.exists) {
      return NextResponse.json({ error: '출하 문서를 찾을 수 없습니다.' }, { status: 404 });
    }

    const shipData = shipSnap.data() || {};
    const lines = shipData.lines;

    const parsedLot = await parseConfirmLotBody(req, id, lines);
    if (!parsedLot.ok) {
      return parsedLot.response;
    }
    const { reqHash, mergedLines, normalizedLot } = parsedLot.data;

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

    const wrappedDb = new Proxy(db, {
      get(target, prop, receiver) {
        if (prop === 'runTransaction') {
          return async (cb: (transaction: any) => Promise<any>) => {
            return target.runTransaction(async (transaction: any) => {
              await validateAndApplyShipmentSerialsInTx(
                transaction,
                target,
                userCompanyCode,
                warehouseId,
                mergedLines,
                {
                  shipmentId: id,
                  shipmentNo: shipData.shipment_no || '',
                  clientId: shipData.client_id,
                  clientName: shipData.client_name,
                  uid,
                }
              );
              return await cb(transaction);
            });
          };
        }
        return Reflect.get(target, prop, receiver);
      },
    });

    const txResult = await executeShipment(wrappedDb, {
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
    if (caught instanceof LotGuardError) {
      return apiError(caught);
    }
    if (caught instanceof ShipmentSerialError || caught?.code === 'SERIALS_REQUIRED' || caught?.code === 'SERIAL_NOT_IN_STOCK' || caught?.code === 'SERIAL_DUPLICATE') {
      const code = caught?.code || 'SERIAL_ERROR';
      const defaultMsg = code === 'SERIALS_REQUIRED' ? '시리얼 관리 품목은 시리얼 목록이 필수입니다.' : '시리얼 처리 오류가 발생했습니다.';
      return NextResponse.json({ error: defaultMsg, code }, { status: caught?.status || 409 });
    }

    const s = caught?.status ?? caught?.statusCode;
    if (typeof s === 'number' && Number.isInteger(s) && s >= 400 && s < 500) {
      return NextResponse.json({
        error: '요청 처리 실패',
        ...(caught?.code ? { code: caught.code } : {}),
      }, { status: s });
    }

    return apiError(caught, '출하 처리 중 서버 오류가 발생했습니다.', 500);
  }
}
