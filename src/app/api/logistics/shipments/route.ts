import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { type RankType } from '@/constants/rankWeight';
import { isHqBranch } from '@/lib/branch/isHqBranch';
import { getPostingMode } from '@/lib/finance/postingMode';
import { parseShipmentIdempotencyKey } from '@/lib/logistics/shipmentIdempotency';
import { computeShipmentLotRequestHash, normalizeLotLines } from '@/lib/inventory/lots/lotDto';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { validateAndNormalizeShipmentLines } from '@/lib/logistics/shipmentLines';
import { executeShipment } from '@/lib/logistics/executeShipment';
import { readBranchSwitch, scopeAdminQuery } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';
import { emitWebhook } from '@/lib/webhooks/emitWebhook';
import { validateAndApplyShipmentSerialsInTx, ShipmentSerialError } from '@/services/inventory/serials/shipmentSerials';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    const company_code = authResult.userData.company_code, branch = authResult.userData.branch || '';
    const switchOn = await readBranchSwitch(db, company_code);
    const scope = branchScope(authResult.userData, switchOn);

    const shipCol = db.collection('Companies').doc(company_code).collection('Shipments');
    let q: any;
    if (scope === 'ALL') {
      const isHQ = isHqBranch(branch) || authResult.userData.role === 'master' || authResult.userData.role === 'admin';
      q = shipCol.orderBy('created_at', 'desc').limit(100);
      if (!isHQ && branch) q = shipCol.where('branch_id', '==', branch).orderBy('created_at', 'desc').limit(100);
    } else {
      q = scopeAdminQuery(shipCol, scope).orderBy('created_at', 'desc').limit(100);
    }

    const snap = await q.get().catch(async () => {
      if (scope !== 'ALL') return scopeAdminQuery(shipCol, scope).limit(100).get();
      return shipCol.limit(100).get();
    });
    const shipments = snap.docs.map((doc: any) => ({ id: doc.id, ...doc.data() }));
    return NextResponse.json({ success: true, shipments });
  } catch (error: any) { return apiError(error); }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    const { uid, userData } = authResult, userCompanyCode = userData.company_code, userRole = userData.role || 'user', userBranch = userData.branch || '';
    if (userRole !== 'master' && userRole !== 'admin' && !(await checkWritePermission(uid, userCompanyCode, 'canManageWarehouse', db))) {
      return NextResponse.json({ error: '물류 창고 관리 권한(canManageWarehouse)이 없습니다.' }, { status: 403 });
    }
    const rawKey = req.headers.get('idempotency-key') || req.headers.get('Idempotency-Key');
    const { valid, key } = parseShipmentIdempotencyKey(rawKey);
    if (!valid) return NextResponse.json({ error: 'Idempotency-Key 형식이 올바르지 않습니다.' }, { status: 400 });
    const body = await req.json();
    const { salesOrderId, warehouseId, trackingNumber, carrierName, items, lines, memo, clientName = body.client_name } = body;
    if (!warehouseId || typeof warehouseId !== 'string' || !warehouseId.trim()) return NextResponse.json({ error: '출고 창고 지정(warehouseId)은 필수입니다.' }, { status: 400 });
    const whSnap = await db.collection('Companies').doc(userCompanyCode).collection('Inventory_Lists').doc(warehouseId).get();
    if (!whSnap.exists || whSnap.data()?.is_deleted === true) return NextResponse.json({ error: '지정된 출고 창고가 존재하지 않거나 삭제된 창고입니다.' }, { status: 400 });
    if (!salesOrderId || typeof salesOrderId !== 'string' || !salesOrderId.trim()) return NextResponse.json({ error: '수주 건 ID(salesOrderId)가 필요합니다.' }, { status: 400 });
    let financeOn = false;
    try { financeOn = Boolean((await (await import('@/lib/moduleEntitlement')).checkModuleEntitlement(userCompanyCode, 'finance', userRole))?.allowed); } catch {}
    const postingMode = financeOn ? await getPostingMode(db, userCompanyCode) : null;

    validateAndNormalizeShipmentLines(lines, items);
    const normalizedLots = normalizeLotLines(body);

    const requestHash = computeShipmentLotRequestHash({
      salesOrderId, warehouseId, lines: normalizedLots.lines, items,
      ...(normalizedLots.lot_ack_unassigned !== undefined ? { lot_ack_unassigned: normalizedLots.lot_ack_unassigned } : {}),
      ...(normalizedLots.lot_override_reason !== undefined ? { lot_override_reason: normalizedLots.lot_override_reason } : {}),
    });
    const shipCol = db.collection('Companies').doc(userCompanyCode).collection('Shipments');
    const shipmentRef = key ? shipCol.doc(`SHP_${key}`) : shipCol.doc();
    const salesOrderRef = db.collection('Companies').doc(userCompanyCode).collection('SalesOrders').doc(salesOrderId);
    const shipmentNo = await generateDocNumber({ company_code: userCompanyCode, prefix: 'SH' });

    let shipEvt: any = null;
    const wrappedDb = new Proxy(db, {
      get(target, prop, receiver) {
        if (prop === 'runTransaction') {
          return async (cb: (transaction: any) => Promise<any>) => {
            return target.runTransaction(async (transaction: any) => {
              shipEvt = null;
              await validateAndApplyShipmentSerialsInTx(
                transaction,
                target,
                userCompanyCode,
                warehouseId,
                lines || items || [],
                {
                  shipmentId: shipmentRef.id,
                  shipmentNo,
                  clientId: body.client_id,
                  clientName,
                  uid,
                }
              );
              const wrappedTx = new Proxy(transaction, {
                get(txTarget, txProp, txReceiver) {
                  if (txProp === 'set') {
                    return (ref: any, data: any, ...args: any[]) => {
                      if (ref === shipmentRef || ref?.id === shipmentRef?.id) {
                        shipEvt = {
                          id: ref.id,
                          shipment_no: data.shipment_no,
                          sales_order_id: data.sales_order_id,
                          sales_order_no: data.sales_order_no || '',
                          client_id: data.client_id ?? null,
                          client_name: data.client_name,
                          status: data.status,
                          total_amount: data.total_amount,
                        };
                      }
                      return txTarget.set(ref, data, ...args);
                    };
                  }
                  const val = Reflect.get(txTarget, txProp, txReceiver);
                  return typeof val === 'function' ? val.bind(txTarget) : val;
                },
              });
              return await cb(wrappedTx);
            });
          };
        }
        const val = Reflect.get(target, prop, receiver);
        return typeof val === 'function' ? val.bind(target) : val;
      },
    });

    const txResult = await executeShipment(wrappedDb, {
      company_code: userCompanyCode,
      salesOrderId,
      warehouseId,
      lines,
      items,
      key,
      requestHash,
      shipmentRef,
      salesOrderRef,
      shipmentNo,
      uid,
      userRole,
      userBranch,
      callerRank: (userData.rank as RankType) || '사원',
      userName: userData.user_name || '담당자',
      trackingNumber,
      carrierName,
      memo,
      clientName,
      financeOn,
      postingMode,
      userData,
      lot: {
        lines: normalizedLots.lines,
        ...(normalizedLots.lot_ack_unassigned !== undefined ? { lot_ack_unassigned: normalizedLots.lot_ack_unassigned } : {}),
        ...(normalizedLots.lot_override_reason !== undefined ? { lot_override_reason: normalizedLots.lot_override_reason } : {}),
      },
    });
    if (shipEvt) {
      emitWebhook(userCompanyCode, 'shipment.created', shipEvt.id, shipEvt);
    }
    return NextResponse.json({ success: true, ...txResult });
  } catch (error: any) {
    if (error?.name === 'LotGuardError' || (typeof error?.code === 'string' && error.code.startsWith('LOT_'))) {
      return apiError(error);
    }
    if (error instanceof ShipmentSerialError || error?.code === 'SERIALS_REQUIRED' || error?.code === 'SERIAL_NOT_IN_STOCK' || error?.code === 'SERIAL_DUPLICATE') {
      const code = error?.code || 'SERIAL_ERROR';
      const defaultMsg = code === 'SERIALS_REQUIRED' ? '시리얼 관리 품목은 시리얼 목록이 필수입니다.' : '시리얼 처리 오류가 발생했습니다.';
      return NextResponse.json({ error: defaultMsg, code }, { status: error?.status || 409 });
    }
    const s = error?.status ?? error?.statusCode;
    if (typeof s === 'number' && Number.isInteger(s) && s >= 400 && s < 500) {
      return NextResponse.json({ error: error.message || '요청 처리 실패', ...(error?.code ? { code: error.code } : {}) }, { status: s });
    }
    return apiError(error, '출하 처리 중 서버 오류가 발생했습니다.', 500);
  }
}
