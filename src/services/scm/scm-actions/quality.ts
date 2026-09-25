import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { toKstDateString } from "@/lib/kst";
import { JournalEntrySchema, assertBalanced } from "@/validators/journalEntry.schema";
import type { ScmActionContext } from "./types";

function getPoPrice(poItemsSnap: any, poData: any, itemId: string, fallback?: any) {
  let found: any = null;
  if (poItemsSnap?.empty === false) {
    found = poItemsSnap.docs.map((d: any) => ({ ...d.data(), id: d.id })).find((d: any) => (d.item_id || d.id || d.sku_code) === itemId);
  }
  if (!found && Array.isArray(poData?.items)) {
    found = poData.items.find((it: any) => (it.item_id || it.sku_code) === itemId);
  }
  const raw = found ? (found.unit_price ?? found.price ?? found.cost_price ?? found.unitPrice) : fallback;
  return { itemName: found?.item_name || "", unitPrice: typeof raw === "number" && !isNaN(raw) && raw > 0 ? raw : null };
}

function recordReturnJournal(ref: any, tx: any, uid: string, docId: string, desc: string, amount: number) {
  const data = {
    type: "MANUAL" as const, date: toKstDateString(), total_amount: amount, description: desc,
    source: "PURCHASE_RETURN", source_doc_id: docId, status: "DRAFT" as const,
    lines: [
      { account_code: "251", account_name: "외상매입금", debit: amount, credit: 0, memo: "반품 외상매입금 차감" },
      { account_code: "146", account_name: "상품", debit: 0, credit: amount, memo: "반품 상품 대변 차감" },
    ],
    created_at: new Date().toISOString(), created_by: uid,
  };
  JournalEntrySchema.parse(data);
  assertBalanced(data);
  tx.set(ref, data);
}

const stripUndefined = (obj: Record<string, any>) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));

export async function handleVisionFeedback(context: ScmActionContext) {
  const { payload, companyRef, uid, company_code } = context;
  await companyRef.collection("VisionFeedbackLogs").doc().set({ ...payload.feedbackData, company_code, operator_id: uid, created_at: new Date().toISOString() });
  return NextResponse.json({ success: true });
}

export async function handleProcessReturn(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid } = context;
  if (payload?.action === "CREATE_POST_RECEIPT_RETURN" || payload?.return_type === "POST_RECEIPT" || (!payload?.returnId && (payload?.order_id || payload?.inbound_id))) {
    return handleCreatePostReceiptReturn(context);
  }
  try {
    const returnId = payload?.returnId || payload?.return_id || payload?.id;
    if (!returnId || typeof returnId !== "string" || !returnId.trim()) return NextResponse.json({ error: "반품 ID는 필수입니다." }, { status: 400 });
    const returnRef = companyRef.collection("Returns").doc(returnId);
    await adminDb.runTransaction(async (tx: any) => {
      const retSnap = await tx.get(returnRef);
      if (!retSnap.exists) throw Object.assign(new Error("반품 문서를 찾을 수 없습니다."), { status: 404 });
      const retData = retSnap.data()!;
      if (retData.status === "COMPLETED") throw Object.assign(new Error("이미 완료된 반품 건입니다."), { status: 409 });

      const qty = Number(retData.qty ?? retData.quantity ?? 0), inbId = retData.source_inbound || retData.inbound_id;
      let inbData: any = null;
      if (inbId) {
        const inbSnap = await tx.get(companyRef.collection("InboundOrders").doc(inbId));
        if (inbSnap.exists) inbData = inbSnap.data();
      }
      const poId = retData.order_id || inbData?.order_id || retData.purchase_order_id;
      let poData: any = null, poItemsSnap: any = null, pjSnap: any = null;
      if (poId) {
        const pRef = companyRef.collection("PurchaseOrders").doc(poId);
        const pSnap = await tx.get(pRef);
        if (pSnap.exists) poData = pSnap.data();
        poItemsSnap = await tx.get(pRef.collection("Items"));
        pjSnap = await tx.get(companyRef.collection("JournalEntries").where("source", "==", "PURCHASE").where("source_doc_id", "==", poId).limit(1));
      }

      const supplierId = retData.supplier_id || poData?.supplier_id || poData?.vendor_id || (void 0);
      const { unitPrice } = getPoPrice(poItemsSnap, poData, retData.item_id, retData.unit_price);
      const hasPj = Boolean(pjSnap && !pjSnap.empty), amount = unitPrice != null ? Math.round(qty * unitPrice) : (void 0);
      let journalSkippedReason: string | undefined;
      if (!hasPj || unitPrice == null) journalSkippedReason = !hasPj ? "NO_PURCHASE_JOURNAL" : "NO_UNIT_PRICE";

      const updateData = stripUndefined({
        status: "COMPLETED", processed_by: uid, processed_at: new Date().toISOString(), replacement_pending_qty: qty,
        supplier_id: supplierId, unit_price: unitPrice ?? null, amount,
        journal_skipped_reason: journalSkippedReason,
      });
      tx.update(returnRef, updateData);

      if (hasPj && unitPrice != null && amount && amount > 0) {
        recordReturnJournal(companyRef.collection("JournalEntries").doc(), tx, uid, returnId, `검수 불량 반품 전표 (${returnId})`, amount);
      }
    });
    return NextResponse.json({ success: true, returnId });
  } catch (error: any) {
    const s = error?.status ?? error?.statusCode;
    if (typeof s === "number" && s >= 400 && s <= 599) return NextResponse.json({ error: error.message || "반품 처리 실패" }, { status: s });
    return NextResponse.json({ error: "서버 내부 오류가 발생했습니다." }, { status: 500 });
  }
}

export async function handleCreatePostReceiptReturn(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  try {
    const { order_id, purchase_order_id, inbound_id, source_inbound, item_id, itemId, qty: q, quantity, warehouse_id, warehouseId, reason } = payload || {};
    const poId = order_id || purchase_order_id, inbId = inbound_id || source_inbound, itId = item_id || itemId, whId = warehouse_id || warehouseId;
    const qty = Number(q ?? quantity ?? 0);
    if (!itId || typeof itId !== "string" || !itId.trim()) return NextResponse.json({ error: "품목 ID는 필수입니다." }, { status: 400 });
    if (!whId || typeof whId !== "string" || !whId.trim()) return NextResponse.json({ error: "창고 ID는 필수입니다." }, { status: 400 });
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty <= 0) return NextResponse.json({ error: "반품 수량은 1 이상의 정수여야 합니다." }, { status: 400 });

    const returnRef = companyRef.collection("Returns").doc();
    await adminDb.runTransaction(async (tx: any) => {
      const whSnap = await tx.get(companyRef.collection("Inventory_Lists").doc(whId));
      if (!whSnap.exists || whSnap.data()?.is_deleted === true) throw Object.assign(new Error("창고를 찾을 수 없습니다."), { status: 400 });

      const whItemsColl = companyRef.collection("Lists").doc(whId).collection("Items"), byIdRef = whItemsColl.doc(itId);
      const byIdSnap = await tx.get(byIdRef);
      let whStockRef = byIdRef, whStockQty = 0, stockItemName = "";
      if (byIdSnap.exists) {
        whStockQty = Number(byIdSnap.data()?.quantity || 0);
        stockItemName = byIdSnap.data()?.item_name || "";
      } else {
        const skuSnap = await tx.get(whItemsColl.where("sku_code", "==", itId).limit(1));
        if (!skuSnap.empty) {
          whStockRef = skuSnap.docs[0].ref;
          whStockQty = Number(skuSnap.docs[0].data()?.quantity || 0);
          stockItemName = skuSnap.docs[0].data()?.item_name || "";
        }
      }
      if (whStockQty < qty) throw Object.assign(new Error(`창고 재고가 부족합니다. (재고: ${whStockQty}, 요청: ${qty})`), { status: 409 });

      let resolvedPoId = poId;
      if (!resolvedPoId && inbId) {
        const inbSnap = await tx.get(companyRef.collection("InboundOrders").doc(inbId));
        if (inbSnap.exists) resolvedPoId = inbSnap.data()?.order_id;
      }
      let poData: any = null, poItemsSnap: any = null, pjSnap: any = null;
      if (resolvedPoId) {
        const pRef = companyRef.collection("PurchaseOrders").doc(resolvedPoId);
        const pSnap = await tx.get(pRef);
        if (pSnap.exists) poData = pSnap.data();
        poItemsSnap = await tx.get(pRef.collection("Items"));
        pjSnap = await tx.get(companyRef.collection("JournalEntries").where("source", "==", "PURCHASE").where("source_doc_id", "==", resolvedPoId).limit(1));
      }

      const supplierId = poData?.supplier_id || poData?.vendor_id || payload?.supplier_id || (void 0);
      const { unitPrice, itemName } = getPoPrice(poItemsSnap, poData, itId, payload?.unit_price);
      const hasPj = Boolean(pjSnap && !pjSnap.empty), amount = unitPrice != null ? Math.round(qty * unitPrice) : (void 0);
      let journalSkippedReason: string | undefined;
      if (!hasPj || unitPrice == null) journalSkippedReason = !hasPj ? "NO_PURCHASE_JOURNAL" : "NO_UNIT_PRICE";

      tx.update(whStockRef, { quantity: whStockQty - qty, updated_at: FieldValue.serverTimestamp() });
      tx.set(companyRef.collection("Inventory_Transactions").doc(), {
        company_code, item_id: itId, item_name: stockItemName || itemName || "", list_id: whId, type: "OUT",
        quantity: qty, previous_quantity: whStockQty, new_quantity: whStockQty - qty,
        created_at: FieldValue.serverTimestamp(), created_by: uid, memo: "입고 후 반품",
      });

      const retDoc = stripUndefined({
        return_type: "POST_RECEIPT", status: "COMPLETED", source_inbound: inbId || null,
        order_id: resolvedPoId || null, item_id: itId, qty, reason: reason || "입고 후 반품",
        warehouse_id: whId, processed_by: uid, processed_at: new Date().toISOString(),
        created_at: new Date().toISOString(), supplier_id: supplierId,
        unit_price: unitPrice ?? null, amount,
        journal_skipped_reason: journalSkippedReason,
      });
      tx.set(returnRef, retDoc);

      if (hasPj && unitPrice != null && amount && amount > 0) {
        recordReturnJournal(companyRef.collection("JournalEntries").doc(), tx, uid, returnRef.id, `입고 후 반품 전표 (${returnRef.id})`, amount);
      }
    });
    return NextResponse.json({ success: true, returnId: returnRef.id });
  } catch (error: any) {
    const s = error?.status ?? error?.statusCode;
    if (typeof s === "number" && s >= 400 && s <= 599) return NextResponse.json({ error: error.message || "입고 후 반품 처리 실패" }, { status: s });
    return NextResponse.json({ error: "서버 내부 오류가 발생했습니다." }, { status: 500 });
  }
}

export async function handleClaimQuality(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  const claimData = payload.claimData || payload, claimRef = companyRef.collection("QualityClaims").doc();
  const supplierId = claimData.supplier_id || claimData.supplierId || claimData.order_number || "default_supplier";
  await adminDb.runTransaction(async (tx: any) => {
    tx.set(claimRef, { ...claimData, company_code, created_by: uid, created_at: new Date().toISOString(), status: "PENDING" });
    const defectQty = Number(claimData.defect_qty || claimData.quantity || 0);
    tx.set(companyRef.collection("SupplierQualityStats").doc(supplierId), {
      total_claims: FieldValue.increment(1), defective_units: FieldValue.increment(defectQty),
      last_claim_date: new Date().toISOString(), updated_at: new Date().toISOString()
    }, { merge: true });
  });
  return NextResponse.json({ success: true, claimId: claimRef.id });
}

export async function handleResolveQualityClaim(context: ScmActionContext) {
  const { payload, companyRef, uid } = context;
  await companyRef.collection("QualityClaims").doc(payload.claimId).update({ status: "RESOLVED", resolved_by: uid, resolved_at: new Date().toISOString() });
  return NextResponse.json({ success: true });
}
