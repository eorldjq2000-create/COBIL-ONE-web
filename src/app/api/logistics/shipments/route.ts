import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { FieldValue } from 'firebase-admin/firestore';
import { checkWritePermission } from '@/utils/permissions';
import { RankWeight, type RankType } from '@/constants/rankWeight';
import { isHqBranch, sameBranch } from '@/lib/branch/isHqBranch';
import { getPostingMode, resolveEntryStatus } from '@/lib/finance/postingMode';
import { buildSaleLedger, buildSalesJournal } from '@/services/sales/clientLedger';
import { toKstDateString } from '@/lib/kst';
import { assertMonthOpen } from '@/lib/finance/monthLock';
import { checkShipmentIdempotency, computeShipmentRequestHash, parseShipmentIdempotencyKey } from '@/lib/logistics/shipmentIdempotency';
import { assertAvailable } from '@/lib/inventory/availableQty';
import { generateDocNumber } from '@/lib/counters/docCounters';

const err = (msg: string, status: number, code?: string) => Object.assign(new Error(msg), { status, code });

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    const company_code = authResult.userData.company_code, branch = authResult.userData.branch || '';
    const isHQ = isHqBranch(branch) || authResult.userData.role === 'master' || authResult.userData.role === 'admin';
    let q = db.collection('Companies').doc(company_code).collection('Shipments').orderBy('created_at', 'desc').limit(100);
    if (!isHQ && branch) q = db.collection('Companies').doc(company_code).collection('Shipments').where('branch_id', '==', branch).orderBy('created_at', 'desc').limit(100) as any;
    const snap = await q.get(), shipments = snap.docs.map((doc: any) => ({ id: doc.id, ...doc.data() }));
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
    if (lines != null) {
      if (!Array.isArray(lines) || lines.length === 0) return NextResponse.json({ error: '출하할 품목이 선택되지 않았습니다.' }, { status: 400 });
      const lk = lines.map((l: any) => String(l?.item_key ?? '').trim());
      if (lk.some((k: string) => !k) || new Set(lk).size !== lk.length) return NextResponse.json({ error: '같은 품목이 중복으로 요청되었습니다.' }, { status: 400 });
      for (const l of lines) if (!Number.isInteger(Number(l?.qty)) || Number(l?.qty) < 1) return NextResponse.json({ error: '출하 수량은 1 이상의 정수여야 합니다.' }, { status: 400 });
    }
    if (Array.isArray(items) && items.length > 0) {
      const ik = items.map((it: any) => it.item_id || it.docId || it.item_name);
      if (new Set(ik).size !== ik.length) return NextResponse.json({ error: '같은 품목이 중복으로 요청되었습니다.' }, { status: 400 });
      for (const it of items) if (it.qty !== undefined && (!Number.isInteger(Number(it.qty)) || Number(it.qty) < 1)) return NextResponse.json({ error: '출하 수량은 1 이상의 정수여야 합니다.' }, { status: 400 });
    }
    const requestHash = computeShipmentRequestHash({ salesOrderId, warehouseId, lines, items });
    const shipCol = db.collection('Companies').doc(userCompanyCode).collection('Shipments');
    const shipmentRef = key ? shipCol.doc(`SHP_${key}`) : shipCol.doc();
    const salesOrderRef = db.collection('Companies').doc(userCompanyCode).collection('SalesOrders').doc(salesOrderId);
    const shipmentNo = await generateDocNumber({ company_code: userCompanyCode, prefix: 'SH' });
    const txResult = await db.runTransaction(async (transaction: any) => {
      const idem = await checkShipmentIdempotency(transaction, shipmentRef, key, requestHash);
      if (idem) return idem;
      const salesOrderDoc = await transaction.get(salesOrderRef);
      if (!salesOrderDoc.exists) throw err('해당 수주 건을 찾을 수 없습니다.', 404);
      const salesData = salesOrderDoc.data()!;
      if (['CANCELED', 'CANCELLED', 'REJECTED'].includes(salesData.status)) throw err('취소되었거나 거부된 수주 건은 출하할 수 없습니다.', 409);
      if (salesData.status === 'SHIPPED') throw err('이미 전량 출하 완료된 수주 건입니다.', 400);
      const targetBranch = salesData.branch_id || '';
      const isCallerHQ = isHqBranch(userBranch), callerRank = (authResult.userData.rank as RankType) || '사원', isMasterOrAdmin = userRole === 'master' || userRole === 'admin';
      if (!targetBranch && !isMasterOrAdmin && !isCallerHQ) throw err('본사 수주에 대한 출고 권한이 없습니다.', 403);
      if (targetBranch) {
        const isHQDirector = isMasterOrAdmin || callerRank === '대표' || (isCallerHQ && (callerRank === '이사' || (RankWeight[callerRank] ?? 0) >= 90));
        if (!sameBranch(userBranch, targetBranch) && !isHQDirector) throw err('타 지점 수주에 대한 출고 권한이 없습니다.', 403);
      }
      const itemsSubSnap = await transaction.get(salesOrderRef.collection('Items'));
      const hasSubcollection = !itemsSubSnap.empty;
      let currentOrderItems = hasSubcollection ? itemsSubSnap.docs.map((d: any) => ({ docId: d.id, ref: d.ref, ...d.data() }))
        : (Array.isArray(salesData.items) ? salesData.items.map((it: any, idx: number) => ({ docId: it.item_id || `item_${idx}`, ...it })) : []);
      if (currentOrderItems.length === 0) throw err('수주 건에 품목이 존재하지 않습니다.', 400);
      const itemKeys = currentOrderItems.map((it: any) => it.item_id || it.docId);
      if (new Set(itemKeys).size !== itemKeys.length) throw err('수주 품목 목록에 중복된 품목이 존재합니다.', 400);
      for (const oi of currentOrderItems) {
        const rawQty = oi.quantity !== undefined ? oi.quantity : oi.qty;
        if (rawQty === undefined || rawQty === null || rawQty === '' || isNaN(Number(rawQty)) || Number(rawQty) <= 0) throw err('수주 품목의 원래 수량 정보가 없거나 유효하지 않습니다.', 400);
      }
      let requestedItems: any[] = [];
      const matchedIdxSet = new Set<number>();
      if (Array.isArray(lines) && lines.length > 0) {
        for (const line of lines) {
          const lk = String(line.item_key ?? '').trim();
          const matchedIdx = currentOrderItems.findIndex((oi: any, idx: number) =>
            lk === String(oi.docId) || (oi.item_id && lk === String(oi.item_id)) || String(idx) === lk
          );
          if (matchedIdx === -1) throw err(`수주 품목을 찾을 수 없습니다: ${lk}`, 400);
          if (matchedIdxSet.has(matchedIdx)) throw err('같은 품목이 중복으로 요청되었습니다.', 400);
          matchedIdxSet.add(matchedIdx);
          const shipQty = Number(line.qty);
          if (!Number.isInteger(shipQty) || shipQty < 1) throw err('출하 수량은 1 이상의 정수여야 합니다.', 400);
          const oi = currentOrderItems[matchedIdx], rem = (Number(oi.quantity ?? oi.qty) || 0) - (Number(oi.shipped_qty) || 0);
          if (shipQty > rem) throw err(`출하 수량(${shipQty}개)이 품목(${oi.item_name || oi.docId})의 잔여 수량(${rem}개)을 초과할 수 없습니다.`, 400);
          requestedItems.push({ item_id: oi.item_id || oi.docId, item_name: oi.item_name || oi.docId, spec: oi.spec || '', qty: shipQty, unit_price: Number(oi.price ?? oi.unit_price ?? 0), matchedIdx });
        }
      } else {
        requestedItems = currentOrderItems.map((oi: any, idx: number) => ({ item_id: oi.item_id || oi.docId, item_name: oi.item_name || oi.docId, spec: oi.spec || '', qty: (Number(oi.quantity ?? oi.qty) || 0) - (Number(oi.shipped_qty) || 0), unit_price: Number(oi.price ?? oi.unit_price ?? 0), matchedIdx: idx })).filter((it: any) => it.qty > 0);
      }
      if (requestedItems.length === 0) throw err('출하 가능한 잔여 품목이 없습니다.', 400);
      let calculatedShipmentAmount = 0, calculatedSupplyAmount = 0, calculatedVatAmount = 0;
      const updatedOrderItems = currentOrderItems.map((oi: any, idx: number) => {
        const total = Number(oi.quantity ?? oi.qty) || 0, prev = Number(oi.shipped_qty) || 0;
        const req = requestedItems.find((r: any) => r.matchedIdx === idx), shipQty = req ? req.qty : 0, newShipped = prev + shipQty;
        if (shipQty > 0) {
          const lSupply = shipQty * (Number(oi.price ?? oi.unit_price) || 0);
          calculatedShipmentAmount += lSupply; calculatedSupplyAmount += lSupply; calculatedVatAmount += Math.floor(lSupply * 0.1);
        }
        return { ...oi, shipped_qty: newShipped, remaining_qty: total - newShipped, ...(oi.quantity !== undefined ? { quantity: oi.quantity } : {}), ...(oi.qty !== undefined ? { qty: oi.qty } : {}) };
      });
      const whItemsRef = db.collection('Companies').doc(userCompanyCode).collection('Lists').doc(warehouseId).collection('Items');
      const whUpdates: { ref: any; currentQty: number; shipQty: number; itemId: string; itemName: string }[] = [];
      for (const it of requestedItems) {
        const shipQty = Number(it.qty) || 0;
        if (shipQty <= 0) continue;
        let whDocSnap: any = null;
        if (it.item_id) {
          const snap = await transaction.get(whItemsRef.doc(it.item_id));
          if (snap.exists) whDocSnap = snap;
          else { const qSnap = await transaction.get(whItemsRef.where('sku_code', '==', it.item_id).limit(1)); if (!qSnap.empty) whDocSnap = qSnap.docs[0]; }
        }
        if (!whDocSnap && it.item_name) {
          const nameSnap = await transaction.get(whItemsRef.where('item_name', '==', it.item_name).limit(1));
          if (!nameSnap.empty) whDocSnap = nameSnap.docs[0];
        }
        if (!whDocSnap) throw err(`[출하 재고 부족] ${it.item_name || it.item_id}의 창고 재고가 존재하지 않습니다.`, 409);
        const whData = typeof whDocSnap.data === 'function' ? whDocSnap.data() : whDocSnap.data;
        assertAvailable(whData, shipQty, it.item_name || it.item_id);
        const currentWhQty = Number(whData?.quantity || 0);
        it.inventory_item_id = whDocSnap.id; it.inventory_list_id = warehouseId;
        whUpdates.push({ ref: whDocSnap.ref, currentQty: currentWhQty, shipQty, itemId: whDocSnap.id, itemName: it.item_name || whDocSnap.data()?.item_name || it.item_id });
      }
      if (financeOn && (calculatedSupplyAmount + calculatedVatAmount > 0)) await assertMonthOpen(db, userCompanyCode, toKstDateString(), transaction);
      for (const upd of whUpdates) {
        const newQty = upd.currentQty - upd.shipQty;
        transaction.update(upd.ref, { quantity: newQty, updated_at: FieldValue.serverTimestamp() });
        transaction.set(db.collection('Companies').doc(userCompanyCode).collection('Inventory_Transactions').doc(), {
          company_code: userCompanyCode, item_id: upd.itemId, item_name: upd.itemName, list_id: warehouseId, type: 'OUT',
          quantity: upd.shipQty, previous_quantity: upd.currentQty, new_quantity: newQty, created_at: FieldValue.serverTimestamp(),
          created_by: uid, user_name: authResult.userData.user_name || '담당자', memo: `수주 출하 (${salesData.order_number || salesOrderId})`,
        });
      }
      const isFullyShipped = updatedOrderItems.every((it: any) => it.remaining_qty === 0);
      if (hasSubcollection) for (const oi of updatedOrderItems) if (oi.ref) transaction.update(oi.ref, { shipped_qty: oi.shipped_qty, remaining_qty: oi.remaining_qty, updated_at: FieldValue.serverTimestamp() });
      const finalBranchId = salesData.branch_id || userBranch || '본사';
      const resolvedClientName = clientName || salesData.client_name || salesData.client || '기타';
      transaction.set(shipmentRef, {
        shipment_no: shipmentNo, sales_order_id: salesOrderId, sales_order_no: salesData.order_number || '', client_name: resolvedClientName,
        branch_id: finalBranchId, warehouse_id: warehouseId, carrier_name: carrierName || '', tracking_number: trackingNumber || '',
        items: requestedItems.map((it: any) => ({
          item_id: it.item_id, item_name: it.item_name, spec: it.spec || '', qty: Number(it.qty) || 0, unit_price: Number(it.unit_price) || 0,
          total_price: (Number(it.qty) || 0) * (Number(it.unit_price) || 0), inventory_item_id: it.inventory_item_id || null, inventory_list_id: it.inventory_list_id || warehouseId,
        })),
        total_amount: calculatedShipmentAmount, status: isFullyShipped ? 'SHIPPED' : 'PARTIAL_SHIPPED', memo: memo || '', client_id: salesData.client_id ?? null,
        supply_amount: calculatedSupplyAmount, vat: calculatedVatAmount, shipped_at: new Date(), created_at: new Date(), created_by: uid,
        request_hash: requestHash,
      });
      const sl = buildSaleLedger({
        shipmentId: shipmentRef.id, salesOrderId, clientId: salesData.client_id ?? null, clientName: resolvedClientName,
        supply: calculatedSupplyAmount, vat: calculatedVatAmount, branchId: finalBranchId, uid, occurredAt: new Date().toISOString(),
      });
      if (sl) transaction.set(db.collection('Companies').doc(userCompanyCode).collection('clientReceivables').doc(sl.id), sl.data);
      if (financeOn) {
        const sj = buildSalesJournal({ shipmentId: shipmentRef.id, supply: calculatedSupplyAmount, vat: calculatedVatAmount, status: resolveEntryStatus(postingMode, 'AUTO'), uid, clientId: salesData.client_id ?? null });
        if (sj) transaction.set(db.collection('Companies').doc(userCompanyCode).collection('JournalEntries').doc(), sj);
      }
      transaction.update(salesOrderRef, {
        items: updatedOrderItems.map(({ ref, docId, ...rest }: any) => rest),
        status: isFullyShipped ? 'SHIPPED' : 'PARTIALLY_SHIPPED', shipped_at: new Date(), updated_at: new Date(),
      });
      return { shipmentId: shipmentRef.id, shipmentNo };
    });
    return NextResponse.json({ success: true, ...txResult });
  } catch (error: any) {
    const s = error?.status ?? error?.statusCode;
    if (typeof s === 'number' && Number.isInteger(s) && s >= 400 && s < 500) {
      return NextResponse.json({ error: error.message || '요청 처리 실패', ...(error?.code ? { code: error.code } : {}) }, { status: s });
    }
    return apiError(error, '출하 처리 중 서버 오류가 발생했습니다.', 500);
  }
}
