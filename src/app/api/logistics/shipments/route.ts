import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { FieldValue } from 'firebase-admin/firestore';
import { checkWritePermission } from '@/utils/permissions';
import { RankWeight, type RankType } from '@/constants/rankWeight';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    const company_code = authResult.userData.company_code, branch = authResult.userData.branch || '';
    const isHQ = branch === '본사' || branch === 'HQ' || authResult.userData.role === 'master' || authResult.userData.role === 'admin';

    let q = db.collection('Companies').doc(company_code).collection('Shipments').orderBy('created_at', 'desc').limit(100);
    if (!isHQ && branch) q = db.collection('Companies').doc(company_code).collection('Shipments').where('branch_id', '==', branch).orderBy('created_at', 'desc').limit(100) as any;

    const snap = await q.get(), shipments = snap.docs.map((doc: any) => ({ id: doc.id, ...doc.data() }));
    return NextResponse.json({ success: true, shipments });
  } catch (error: any) {
    return apiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    const uid = authResult.uid, userCompanyCode = authResult.userData.company_code;
    const userRole = authResult.userData.role || 'user', userBranch = authResult.userData.branch || '';

    if (userRole !== 'master' && userRole !== 'admin') {
      const canManage = await checkWritePermission(uid, userCompanyCode, 'canManageWarehouse', db);
      if (!canManage) return NextResponse.json({ error: '물류 창고 관리 권한(canManageWarehouse)이 없습니다.' }, { status: 403 });
    }

    const body = await req.json();
    const { salesOrderId, clientName, branchId, warehouseId, trackingNumber, carrierName, items, memo } = body;

    if (!warehouseId || typeof warehouseId !== 'string' || !warehouseId.trim()) return NextResponse.json({ error: '출고 창고 지정(warehouseId)은 필수입니다.' }, { status: 400 });

    const whRef = db.collection('Companies').doc(userCompanyCode).collection('Inventory_Lists').doc(warehouseId);
    const whSnap = await whRef.get();
    if (!whSnap.exists || whSnap.data()?.is_deleted === true) return NextResponse.json({ error: '지정된 출고 창고가 존재하지 않거나 삭제된 창고입니다.' }, { status: 400 });
    if (!salesOrderId || typeof salesOrderId !== 'string' || !salesOrderId.trim()) return NextResponse.json({ error: '수주 건 ID(salesOrderId)가 필요합니다.' }, { status: 400 });

    if (Array.isArray(items) && items.length > 0) {
      const itemKeys = items.map((it: any) => it.item_id || it.docId || it.item_name);
      if (new Set(itemKeys).size !== itemKeys.length) return NextResponse.json({ error: '같은 품목이 중복으로 요청되었습니다.' }, { status: 400 });
      for (const it of items) {
        if (it.qty !== undefined) {
          const shipQty = Number(it.qty);
          if (!Number.isInteger(shipQty) || shipQty < 1) return NextResponse.json({ error: '출하 수량은 1 이상의 정수여야 합니다.' }, { status: 400 });
        }
      }
    }

    const shipmentRef = db.collection('Companies').doc(userCompanyCode).collection('Shipments').doc();
    const salesOrderRef = db.collection('Companies').doc(userCompanyCode).collection('SalesOrders').doc(salesOrderId);
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, ''), shipmentNo = `SH-${dateStr}-${Math.floor(1000 + Math.random() * 9000)}`;

    await db.runTransaction(async (transaction: any) => {
      // 1. READ PHASE (ALL transaction.get calls)
      const salesOrderDoc = await transaction.get(salesOrderRef);
      if (!salesOrderDoc.exists) throw Object.assign(new Error('해당 수주 건을 찾을 수 없습니다.'), { status: 404 });

      const salesData = salesOrderDoc.data()!;
      if (['CANCELED', 'CANCELLED', 'REJECTED'].includes(salesData.status)) throw Object.assign(new Error('취소되었거나 거부된 수주 건은 출하할 수 없습니다.'), { status: 409 });
      if (salesData.status === 'SHIPPED') throw Object.assign(new Error('이미 전량 출하 완료된 수주 건입니다.'), { status: 400 });

      const targetBranch = salesData.branch_id || '';
      const isCallerHQ = userBranch === 'HQ' || userBranch === '본사', callerRank = (authResult.userData.rank as RankType) || '사원';
      const isMasterOrAdmin = userRole === 'master' || userRole === 'admin';

      if (!targetBranch) {
        if (!isMasterOrAdmin && !isCallerHQ) throw Object.assign(new Error('본사 수주에 대한 출고 권한이 없습니다.'), { status: 403 });
      } else {
        const isHQDirectorOrAbove = isMasterOrAdmin || callerRank === '대표' || (isCallerHQ && (callerRank === '이사' || (RankWeight[callerRank] ?? 0) >= 90));
        if (userBranch !== targetBranch && !isHQDirectorOrAbove) throw Object.assign(new Error('타 지점 수주에 대한 출고 권한이 없습니다.'), { status: 403 });
      }

      const itemsSubSnap = await transaction.get(salesOrderRef.collection('Items'));
      const hasSubcollection = !itemsSubSnap.empty;
      let currentOrderItems = hasSubcollection
        ? itemsSubSnap.docs.map((d: any) => ({ docId: d.id, ref: d.ref, ...d.data() }))
        : (Array.isArray(salesData.items) ? salesData.items.map((it: any, idx: number) => ({ docId: it.item_id || `item_${idx}`, ...it })) : []);

      if (currentOrderItems.length === 0) throw Object.assign(new Error('수주 건에 품목이 존재하지 않습니다.'), { status: 400 });

      const itemKeys = currentOrderItems.map((it: any) => it.item_id || it.docId);
      if (new Set(itemKeys).size !== itemKeys.length) throw Object.assign(new Error('수주 품목 목록에 중복된 품목이 존재합니다.'), { status: 400 });

      for (const oi of currentOrderItems) {
        const rawQty = oi.quantity !== undefined ? oi.quantity : oi.qty;
        if (rawQty === undefined || rawQty === null || rawQty === '' || isNaN(Number(rawQty)) || Number(rawQty) <= 0) {
          throw Object.assign(new Error('수주 품목의 원래 수량 정보가 없거나 유효하지 않습니다.'), { status: 400 });
        }
      }

      // 요청 본문 items는 무시하고 남은 수량 전부를 출하
      const requestedItems = currentOrderItems.map((oi: any) => {
        const totalOrdered = Number(oi.quantity !== undefined ? oi.quantity : oi.qty);
        const previouslyShipped = Number(oi.shipped_qty || 0);
        return {
          item_id: oi.item_id || oi.docId, item_name: oi.item_name || oi.docId, spec: oi.spec || '',
          qty: totalOrdered - previouslyShipped, unit_price: Number(oi.price ?? oi.unit_price ?? 0),
          totalOrdered, previouslyShipped,
        };
      }).filter((it: any) => it.qty > 0);

      if (requestedItems.length === 0) throw Object.assign(new Error('출하 가능한 잔여 품목이 없습니다.'), { status: 400 });

      let calculatedShipmentAmount = 0;
      const updatedOrderItems = currentOrderItems.map((orderItem: any) => {
        const totalOrdered = Number(orderItem.quantity !== undefined ? orderItem.quantity : orderItem.qty);
        const previouslyShipped = Number(orderItem.shipped_qty || 0);
        const shipQty = Math.max(0, totalOrdered - previouslyShipped);
        const newShipped = previouslyShipped + shipQty;
        if (shipQty > 0) calculatedShipmentAmount += shipQty * (Number(orderItem.price ?? orderItem.unit_price) || 0);
        const updated: any = { ...orderItem, shipped_qty: newShipped, remaining_qty: totalOrdered - newShipped };
        if (orderItem.quantity !== undefined) updated.quantity = orderItem.quantity;
        if (orderItem.qty !== undefined) updated.qty = orderItem.qty;
        return updated;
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
          if (!whDocSnap) {
            const qSnap = await transaction.get(whItemsRef.where('sku_code', '==', it.item_id).limit(1));
            if (!qSnap.empty) whDocSnap = qSnap.docs[0];
          }
        }
        if (!whDocSnap && it.item_name) {
          const nameSnap = await transaction.get(whItemsRef.where('item_name', '==', it.item_name).limit(1));
          if (!nameSnap.empty) whDocSnap = nameSnap.docs[0];
        }
        const currentWhQty = whDocSnap && (whDocSnap.exists || whDocSnap.data) ? Number(whDocSnap.data()?.quantity || 0) : 0;
        if (!whDocSnap || currentWhQty < shipQty) {
          throw Object.assign(new Error(`[출하 재고 부족] ${it.item_name || it.item_id}의 창고 재고(${currentWhQty}개)가 출하 요청 수량(${shipQty}개)보다 부족합니다.`), { status: 409 });
        }
        whUpdates.push({ ref: whDocSnap.ref, currentQty: currentWhQty, shipQty, itemId: whDocSnap.id, itemName: it.item_name || whDocSnap.data()?.item_name || it.item_id });
      }

      // 2. WRITE PHASE (ALL writes: set & update)
      for (const upd of whUpdates) {
        const newQty = upd.currentQty - upd.shipQty;
        transaction.update(upd.ref, { quantity: newQty, updated_at: FieldValue.serverTimestamp() });
        const txRef = db.collection('Companies').doc(userCompanyCode).collection('Inventory_Transactions').doc();
        transaction.set(txRef, {
          company_code: userCompanyCode, item_id: upd.itemId, item_name: upd.itemName, list_id: warehouseId,
          type: 'OUT', quantity: upd.shipQty, previous_quantity: upd.currentQty, new_quantity: newQty,
          created_at: FieldValue.serverTimestamp(), created_by: uid, user_name: authResult.userData.user_name || '담당자', memo: `수주 출하 (${salesData.order_number || salesOrderId})`,
        });
      }

      const isFullyShipped = updatedOrderItems.every((it: any) => it.remaining_qty === 0);
      if (hasSubcollection) {
        for (const oi of updatedOrderItems) if (oi.ref) transaction.update(oi.ref, { shipped_qty: oi.shipped_qty, remaining_qty: oi.remaining_qty, updated_at: FieldValue.serverTimestamp() });
      }

      const shipmentItems = requestedItems.map((it: any) => ({ item_id: it.item_id, item_name: it.item_name, spec: it.spec || '', qty: Number(it.qty) || 0, unit_price: Number(it.unit_price) || 0, total_price: (Number(it.qty) || 0) * (Number(it.unit_price) || 0) }));
      transaction.set(shipmentRef, {
        shipment_no: shipmentNo, sales_order_id: salesOrderId, sales_order_no: salesData.order_number || '', client_name: clientName || salesData.client || '기타',
        branch_id: branchId || salesData.branch_id || userBranch, warehouse_id: warehouseId, carrier_name: carrierName || '', tracking_number: trackingNumber || '',
        items: shipmentItems, total_amount: calculatedShipmentAmount, status: isFullyShipped ? 'SHIPPED' : 'PARTIAL_SHIPPED', memo: memo || '',
        shipped_at: new Date(), created_at: new Date(), created_by: uid,
      });

      transaction.update(salesOrderRef, {
        items: updatedOrderItems.map(({ ref, docId, ...rest }: any) => rest),
        status: isFullyShipped ? 'SHIPPED' : 'PARTIAL_SHIPPED', shipped_at: new Date(), updated_at: new Date(),
      });
    });

    return NextResponse.json({ success: true, shipmentId: shipmentRef.id, shipmentNo });
  } catch (error: any) {
    const rawStatus = error?.status ?? error?.statusCode;
    const isValidStatus = typeof rawStatus === 'number' && Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus <= 599;
    if (isValidStatus) return NextResponse.json({ error: error.message || '요청 처리 실패' }, { status: rawStatus });
    return NextResponse.json({ error: '서버 내부 오류가 발생했습니다.' }, { status: 500 });
  }
}
