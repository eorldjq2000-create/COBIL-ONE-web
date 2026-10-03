import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { processConfirmShipment } from "@/lib/db/processConfirmShipment";
import { getPostingMode, resolveEntryStatus } from "@/lib/finance/postingMode";
import { preparePurchaseJournal, recordPurchaseJournal } from "./purchaseJournal";
import { assertMonthOpen, AccountingMonthLockedError } from "@/lib/finance/monthLock";
import { toKstDateString } from "@/lib/kst";
import { planQmsInbound, verifyQmsInboundInTx, writeQmsInboundInTx } from "@/lib/qms/inboundQuality";
import { validateIdempotencyKey, hashRequestBody } from "@/lib/qms/inspectionService";
import { buildInboundPayable } from "@/lib/finance/supplierLedger";
import type { ScmActionContext } from "./types";
export async function handleInboundCheck(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  try {
    const inb = payload?.inboundData, poId = payload?.order_id || inb?.order_id || inb?.purchase_order_id || inb?.po_id;
    const whId = payload?.warehouse_id || inb?.warehouse_id || inb?.warehouseId, rawItems = payload?.items || inb?.items;
    if (!poId || typeof poId !== "string" || !poId.trim()) return NextResponse.json({ error: "발주서 ID(order_id)는 필수입니다." }, { status: 400 });
    if (!whId || typeof whId !== "string" || !whId.trim()) return NextResponse.json({ error: "입고 창고 ID(warehouse_id)는 필수입니다." }, { status: 400 });
    if (!Array.isArray(rawItems) || rawItems.length === 0) return NextResponse.json({ error: "검수 대상 품목 목록이 비어있습니다." }, { status: 400 });
    for (const item of rawItems) {
      if (!item || !item.item_id || typeof item.item_id !== "string" || !item.item_id.trim()) return NextResponse.json({ error: "유효한 품목 ID(item_id)는 필수입니다." }, { status: 400 });
      const goodQty = item.good_qty, defectQty = item.defect_qty ?? 0;
      if (typeof goodQty !== "number" || !Number.isInteger(goodQty) || goodQty < 0 || typeof defectQty !== "number" || !Number.isInteger(defectQty) || defectQty < 0 || (goodQty + defectQty) < 1) {
        return NextResponse.json({ error: "검수 수량은 0 이상의 정수여야 하며 합계는 1 이상이어야 합니다." }, { status: 400 });
      }
    }
    if (new Set(rawItems.map((it: any) => it.item_id)).size !== rawItems.length) return NextResponse.json({ error: "중복된 품목 ID가 존재합니다." }, { status: 400 });
    const inKey = payload?.inbound_key || inb?.inbound_key;
    if (inKey != null && (typeof inKey !== "string" || !validateIdempotencyKey(inKey))) {
      return NextResponse.json({ error: "유효하지 않은 입고 멱등키(inbound_key)입니다." }, { status: 400 });
    }
    const reqHash = hashRequestBody({ poId, whId, items: rawItems }), inId = inKey ? `IB_${String(inKey).trim()}` : undefined;
    const inboundRef = inId ? companyRef.collection("InboundOrders").doc(inId) : companyRef.collection("InboundOrders").doc();
    if (inKey) {
      const existSnap = await inboundRef.get();
      if (existSnap.exists) {
        const existData = (typeof existSnap.data === 'function' ? existSnap.data() : null) || {};
        if (existData.request_hash && existData.request_hash !== reqHash) return NextResponse.json({ error: "동일한 멱등키에 다른 요청 본문이 전송되었습니다.", code: "IDEMPOTENCY_KEY_REUSED" }, { status: 409 });
        return NextResponse.json({ success: true, inboundId: existSnap.id || inboundRef.id, idempotent: true });
      }
    }
    const [qmsPlan, postingMode] = await Promise.all([planQmsInbound(adminDb, company_code, rawItems), getPostingMode(adminDb, company_code)]);
    let qmsResult = { qms_pending: 0 }, isIdempotentTx = false;
    await adminDb.runTransaction(async (transaction: any) => {
      // 1. READ PHASE (ALL transaction.get calls)
      if (inId) {
        const inSnap = await transaction.get(inboundRef);
        if (inSnap.exists) {
          const inData = inSnap.data() || {};
          if (inData.request_hash && inData.request_hash !== reqHash) throw Object.assign(new Error("동일한 멱등키에 다른 요청 본문이 전송되었습니다."), { status: 409, code: "IDEMPOTENCY_KEY_REUSED" });
          isIdempotentTx = true;
          return;
        }
      }
      const whRef = companyRef.collection("Inventory_Lists").doc(whId), whSnap = await transaction.get(whRef);
      if (!whSnap.exists || whSnap.data()?.is_deleted === true) throw Object.assign(new Error("창고를 찾을 수 없거나 삭제된 창고입니다."), { status: 400 });
      const poRef = companyRef.collection("PurchaseOrders").doc(poId), poSnap = await transaction.get(poRef);
      if (!poSnap.exists) throw Object.assign(new Error("발주서를 찾을 수 없습니다."), { status: 404 });
      const poData = poSnap.data()!;
      if (poData.status === "RECEIVED" || poData.status === "COMPLETED") throw Object.assign(new Error("이미 전량 입고 완료된 발주 건입니다."), { status: 409 });
      if (poData.status !== "APPROVED" && poData.status !== "PENDING_INBOUND") throw Object.assign(new Error(`입고 가능한 발주 상태가 아닙니다. (현재 상태: ${poData.status})`), { status: 409 });
      const poItemsSubSnap = await transaction.get(poRef.collection("Items"));
      const poItemsMap = new Map<string, { ref?: any; item_id: string; item_name?: string; quantity: number; received_qty: number }>();
      if (!poItemsSubSnap.empty) {
        poItemsSubSnap.docs.forEach((d: any) => {
          const data = d.data(), itemId = data.item_id || d.id;
          poItemsMap.set(itemId, { ref: d.ref, item_id: itemId, item_name: data.item_name, quantity: Number(data.quantity ?? data.qty ?? 0), received_qty: Number(data.received_qty ?? 0) });
        });
      } else if (Array.isArray(poData.items)) {
        poData.items.forEach((it: any) => {
          if (it.item_id) poItemsMap.set(it.item_id, { item_id: it.item_id, item_name: it.item_name,
            quantity: Number(it.quantity ?? it.qty ?? 0), received_qty: Number(it.received_qty ?? 0) });
        });
      }
      for (const item of rawItems) {
        const poItem = poItemsMap.get(item.item_id);
        if (!poItem) throw Object.assign(new Error(`발주서에 포함되지 않은 품목입니다: ${item.item_id}`), { status: 400 });
        if (poItem.received_qty + item.good_qty > poItem.quantity) {
          throw Object.assign(new Error(`입고 수량이 발주 수량을 초과합니다. (발주량: ${poItem.quantity}, 기입고: ${poItem.received_qty}, 요청: ${item.good_qty})`), { status: 400 });
        }
      }
      const whItemsColl = companyRef.collection("Lists").doc(whId).collection("Items");
      const whItemReadResults = new Map<string, { ref: any; exists: boolean; prevQty: number; snapDoc?: any }>();
      for (const item of rawItems) {
        const byIdRef = whItemsColl.doc(item.item_id), byIdSnap = await transaction.get(byIdRef);
        if (byIdSnap.exists) {
          whItemReadResults.set(item.item_id, { ref: byIdRef, exists: true, prevQty: Number(byIdSnap.data()?.quantity || 0), snapDoc: byIdSnap });
        } else {
          const skuSnap = await transaction.get(whItemsColl.where("sku_code", "==", item.item_id).limit(1));
          whItemReadResults.set(item.item_id, !skuSnap.empty ? { ref: skuSnap.docs[0].ref, exists: true, prevQty: Number(skuSnap.docs[0].data()?.quantity || 0), snapDoc: skuSnap.docs[0] } : { ref: byIdRef, exists: false, prevQty: 0 });
        }
      }
      await verifyQmsInboundInTx(transaction, companyRef, qmsPlan);
      const pjPrep = preparePurchaseJournal({ poItemsSnap: poItemsSubSnap, poData, items: rawItems });
      if ('lines' in pjPrep && pjPrep.total > 0) {
        const lockDb = typeof adminDb?.collection === "function" ? adminDb : { collection: () => ({ doc: () => companyRef }) };
        await assertMonthOpen(lockDb, company_code, toKstDateString(), transaction);
      }
      // 2. WRITE PHASE (ALL writes: set, update, delete)
      const inboundPayload: Record<string, any> = { order_id: poId, warehouse_id: whId, company_code, inspected_by: uid, status: "COMPLETED", request_hash: reqHash, inbound_key: inKey || null, created_at: new Date().toISOString() };
      if ('lines' in pjPrep && pjPrep.total > 0) {
        const jRef = companyRef.collection("JournalEntries").doc(), supId = poData.supplier_id || poData.vendor_id;
        recordPurchaseJournal(jRef, transaction, { uid, poId, inboundId: inboundRef.id, total: pjPrep.total,
          status: resolveEntryStatus(postingMode, 'AUTO'), supplierId: supId || undefined });
        inboundPayload.journal_id = jRef.id;
        const pRes = buildInboundPayable({ inboundId: inboundRef.id, poId, total: pjPrep.total, supplierId: supId,
          supplierName: poData.supplier_name, branchId: poData.branch_id, journalId: jRef.id, uid });
        if ('data' in pRes) transaction.set(companyRef.collection("supplierPayables").doc(pRes.id), pRes.data);
        else inboundPayload.ledger_skipped_reason = pRes.skipped;
      } else if ('skipped' in pjPrep) {
        inboundPayload.journal_skipped_reason = pjPrep.skipped;
        if (pjPrep.skipped === 'NO_UNIT_PRICE') inboundPayload.journal_missing_price_items = pjPrep.missing;
      }
      transaction.set(inboundRef, inboundPayload);
      for (const item of rawItems) {
        const goodQty = item.good_qty, defectQty = item.defect_qty ?? 0, itemName = item.item_name || poItemsMap.get(item.item_id)?.item_name || "";
        transaction.set(companyRef.collection("InboundTransactions").doc(), { item_id: item.item_id, qty: goodQty, type: "INBOUND", created_at: new Date().toISOString() });
        if (goodQty > 0) {
          const whStock = whItemReadResults.get(item.item_id)!;
          if (whStock.exists) {
            transaction.update(whStock.ref, { quantity: whStock.prevQty + goodQty, updated_at: FieldValue.serverTimestamp() });
          } else {
            transaction.set(whStock.ref, { sku_code: item.item_id, item_name: itemName, company_code, warehouse_id: whId, quantity: goodQty, created_at: FieldValue.serverTimestamp(), updated_at: FieldValue.serverTimestamp() });
          }
          transaction.set(companyRef.collection("Inventory_Transactions").doc(), { company_code, item_id: item.item_id, item_name: itemName, list_id: whId, type: "IN", quantity: goodQty, previous_quantity: whStock.prevQty, new_quantity: whStock.prevQty + goodQty, created_at: FieldValue.serverTimestamp(), created_by: uid, memo: `입고 검수 합격 입고 (${poId})` });
        }
        if (defectQty > 0) {
          transaction.set(companyRef.collection("Returns").doc(), { source_inbound: inboundRef.id, item_id: item.item_id, qty: defectQty, reason: "검수 불량 검출", status: "PENDING_CONFIRM", created_at: new Date().toISOString() });
          const supplierId = poData.supplier_id || poData.vendor_id;
          if (supplierId) {
            transaction.set(companyRef.collection("SupplierQualityStats").doc(supplierId), { total_claims: FieldValue.increment(1), total_checked_units: FieldValue.increment(goodQty + defectQty), defective_units: FieldValue.increment(defectQty), updated_at: new Date().toISOString() }, { merge: true });
          }
        }
      }
      qmsResult = writeQmsInboundInTx(transaction, companyRef, qmsPlan, inboundRef, poData, rawItems, uid, poId, whId);
      let allItemsCompleted = true;
      if (!poItemsSubSnap.empty) {
        poItemsSubSnap.docs.forEach((itemDoc: any) => {
          const data = itemDoc.data(), itemId = data.item_id || itemDoc.id, matched = rawItems.find((it: any) => it.item_id === itemId);
          const inc = matched ? matched.good_qty : 0, newReceived = Number(data.received_qty || 0) + inc, targetQty = Number(data.quantity ?? data.qty ?? 0);
          transaction.update(itemDoc.ref, { received_qty: newReceived, updated_at: FieldValue.serverTimestamp() });
          if (newReceived < targetQty) allItemsCompleted = false;
        });
      } else if (Array.isArray(poData.items) && poData.items.length > 0) {
        const updatedItems = poData.items.map((pi: any) => {
          const matched = rawItems.find((it: any) => it.item_id === pi.item_id), inc = matched ? matched.good_qty : 0, newReceived = Number(pi.received_qty || 0) + inc, targetQty = Number(pi.quantity ?? pi.qty ?? 0);
          if (newReceived < targetQty) allItemsCompleted = false;
          return { ...pi, received_qty: newReceived };
        });
        transaction.update(poRef, { items: updatedItems });
      }
      const nowTs = FieldValue.serverTimestamp();
      if (allItemsCompleted) transaction.update(poRef, { status: "RECEIVED", updated_at: nowTs, received_at: nowTs });
      else if (rawItems.some((it: any) => (Number(it.good_qty) || 0) > 0)) transaction.update(poRef, { status: "PENDING_INBOUND", updated_at: nowTs });
    });
    if (isIdempotentTx) return NextResponse.json({ success: true, inboundId: inboundRef.id, idempotent: true });
    return NextResponse.json({ success: true, inboundId: inboundRef.id, ...(qmsPlan?.qmsSubscribed ? { qms_pending: qmsResult.qms_pending } : {}) });
  } catch (error: any) {
    if (error instanceof AccountingMonthLockedError || error?.code === 'ACCOUNTING_MONTH_LOCKED') {
      return NextResponse.json({ error: `${error.month || ''}은 회계 마감된 달입니다`, code: 'ACCOUNTING_MONTH_LOCKED' }, { status: 409 });
    }
    const rawStatus = error?.status ?? error?.statusCode;
    if (typeof rawStatus === 'number' && Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus <= 599) {
      return NextResponse.json({ error: error.message || "입고 검수 처리 실패", code: error?.code }, { status: rawStatus });
    }
    return NextResponse.json({ error: "서버 내부 오류가 발생했습니다." }, { status: 500 });
  }
}
export async function handleCreateShipment(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  const { shipmentData, items } = payload, shipmentRef = companyRef.collection("Shipments").doc();
  await adminDb.runTransaction(async (transaction: any) => {
    transaction.set(shipmentRef, { ...shipmentData, company_code, created_by: uid, created_at: new Date().toISOString(), status_history: [{ status: "READY", updated_at: new Date().toISOString(), processor_id: uid }] });
    if (Array.isArray(items)) {
      items.forEach((item) => transaction.set(companyRef.collection("InventoryReservations").doc(), { shipment_id: shipmentRef.id, item_id: item.item_id, qty: item.qty, status: "RESERVED", created_at: new Date().toISOString() }));
    }
  });
  return NextResponse.json({ success: true, shipmentId: shipmentRef.id });
}
export async function handleConfirmShipment(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  const { shipmentId, lcNumber } = payload, whId = payload.warehouseId || payload.warehouse_id;
  if (!whId) return NextResponse.json({ error: "출하 창고 ID(warehouseId)가 필요합니다." }, { status: 400 });
  const lcRef = companyRef.collection("LetterOfCredits").doc(lcNumber || "default_lc"), lcSnap = await lcRef.get();
  const lcStatus = lcSnap.exists ? lcSnap.data()! : { is_expired: false, insurance_coverage_percent: 110 };
  if (lcStatus.is_expired || Number(lcStatus.insurance_coverage_percent || 0) < 110) {
    return NextResponse.json({ error: "수출 대금 거절 리스크 감지로 인해 출하가 잠금되었습니다.", details: "UCP 600 D-Day 기한 초과 또는 적하보험 가입액 110% 미달 하자 감지." }, { status: 403 });
  }
  const reserveSnap = await companyRef.collection("InventoryReservations").where("shipment_id", "==", shipmentId).get();
  for (const doc of reserveSnap.docs) await processConfirmShipment({ shipmentId, productId: doc.data().item_id, quantity: Number(doc.data().qty), warehouseId: whId, company_code });
  await adminDb.runTransaction(async (transaction: any) => {
    for (const doc of reserveSnap.docs) {
      transaction.set(companyRef.collection("InboundTransactions").doc(), { item_id: doc.data().item_id, qty: -Number(doc.data().qty), type: "OUTBOUND", created_at: new Date().toISOString() });
      transaction.delete(doc.ref);
    }
  });
  return NextResponse.json({ success: true });
}
