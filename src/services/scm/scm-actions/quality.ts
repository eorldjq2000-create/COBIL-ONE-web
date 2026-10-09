import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getPostingMode, resolveEntryStatus } from "@/lib/finance/postingMode";
import { getPoPrice, recordReturnJournal, stripUndefined, checkReturnJournalCap, handleClaimQuality, handleResolveQualityClaim } from "./qualityHelpers";
import { assertMonthOpen, AccountingMonthLockedError } from "@/lib/finance/monthLock";
import { toKstDateString } from "@/lib/kst";
import { buildReturnPayable } from "@/lib/finance/supplierLedger";
import type { ScmActionContext } from "./types";
import { assertAvailable } from "@/lib/inventory/availableQty";
import { createStockTxBuffer, applyStockChangeInTx } from "@/lib/inventory/applyStockChange";
import { docBranchUid, actorBranchUid, resolveActorBranchUid } from '@/lib/branch/docBranch';
import { assertLotsAllowed, readLotOutCtx, lotPlanFromBody } from "@/lib/inventory/lots/wireLotOut";
import { withLotMismatchMark } from "@/lib/inventory/lots/lotMismatch";

export { handleClaimQuality, handleResolveQualityClaim };

export async function handleVisionFeedback(context: ScmActionContext) {
  const { payload, companyRef, uid, company_code } = context;
  await companyRef.collection("VisionFeedbackLogs").doc().set({
    ...payload.feedbackData,
    company_code,
    operator_id: uid,
    created_at: new Date().toISOString(),
  });
  return NextResponse.json({ success: true });
}

export async function handleProcessReturn(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  const isPost = payload?.action === "CREATE_POST_RECEIPT_RETURN" || payload?.return_type === "POST_RECEIPT" ||
    (!payload?.returnId && (payload?.order_id || payload?.inbound_id));
  if (isPost) return handleCreatePostReceiptReturn(context);
  try {
    const returnId = payload?.returnId || payload?.return_id || payload?.id;
    if (!returnId || typeof returnId !== "string" || !returnId.trim()) {
      return NextResponse.json({ error: "반품 ID는 필수입니다." }, { status: 400 });
    }
    const returnRef = companyRef.collection("Returns").doc(returnId);

    await adminDb.runTransaction(async (tx: any) => {
      const retSnap = await tx.get(returnRef);
      if (!retSnap.exists) throw Object.assign(new Error("반품 문서를 찾을 수 없습니다."), { status: 404 });
      const retData = retSnap.data()!;
      if (retData.status === "COMPLETED") throw Object.assign(new Error("이미 완료된 반품 건입니다."), { status: 409 });

      const qty = Number(retData.qty ?? retData.quantity ?? 0), inbId = retData.source_inbound || retData.inbound_id;
      let inbData: any = null;
      if (inbId) { const s = await tx.get(companyRef.collection("InboundOrders").doc(inbId)); if (s.exists) inbData = s.data(); }
      const poId = retData.order_id || inbData?.order_id || retData.purchase_order_id;
      let poData: any = null, poItemsSnap: any = null;
      if (poId) {
        const pRef = companyRef.collection("PurchaseOrders").doc(poId), pSnap = await tx.get(pRef);
        if (pSnap.exists) poData = pSnap.data();
        poItemsSnap = await tx.get(pRef.collection("Items"));
      }

      const supplierId = retData.supplier_id || poData?.supplier_id || poData?.vendor_id || (void 0);
      const { unitPrice } = getPoPrice(poItemsSnap, poData, retData.item_id, retData.unit_price);
      const amount = unitPrice != null ? Math.round(qty * unitPrice) : (void 0);

      const updateData = stripUndefined({
        status: "COMPLETED", processed_by: uid, processed_at: new Date().toISOString(), replacement_pending_qty: qty,
        supplier_id: supplierId, unit_price: unitPrice ?? null, amount,
        journal_skipped_reason: "DEFECT_NOT_BOOKED",
      });
      tx.update(returnRef, updateData);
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
    const { order_id, purchase_order_id, inbound_id, source_inbound, item_id, itemId, qty: q, quantity, warehouse_id, warehouseId, reason, lots } = payload || {};
    const poId = order_id || purchase_order_id, inbId = inbound_id || source_inbound, itId = item_id || itemId, whId = warehouse_id || warehouseId;
    const qty = Number(q ?? quantity ?? 0);
    if (!itId || typeof itId !== "string" || !itId.trim()) return NextResponse.json({ error: "품목 ID는 필수입니다." }, { status: 400 });
    if (!whId || typeof whId !== "string" || !whId.trim()) return NextResponse.json({ error: "창고 ID는 필수입니다." }, { status: 400 });
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty <= 0) return NextResponse.json({ error: "반품 수량은 1 이상의 정수여야 합니다." }, { status: 400 });

    const returnRef = companyRef.collection("Returns").doc();
    const [postingMode, actorBranch] = await Promise.all([
      getPostingMode(adminDb, company_code),
      (context as any).userData ? Promise.resolve(actorBranchUid((context as any).userData)) : resolveActorBranchUid(adminDb, company_code, uid),
    ]);
    const entryStatus = resolveEntryStatus(postingMode, "AUTO");
    const lotPlan = lotPlanFromBody(lots, { quantity: qty }), userRole = (context as any).userData?.role || 'staff';
    const mismatchCtx = { db: adminDb, cc: company_code, listId: whId, itemId: itId };

    await withLotMismatchMark(() => adminDb.runTransaction(async (tx: any) => {
      const stockBuffer = createStockTxBuffer();
      const whSnap = await tx.get(companyRef.collection("Inventory_Lists").doc(whId));
      if (!whSnap.exists || whSnap.data()?.is_deleted === true) throw Object.assign(new Error("창고를 찾을 수 없습니다."), { status: 400 });

      const whItemsColl = companyRef.collection("Lists").doc(whId).collection("Items"), byIdRef = whItemsColl.doc(itId);
      const byIdSnap = await tx.get(byIdRef);
      let whStockRef = byIdRef, whStockQty = 0, stockItemName = "", itemData: any = null;
      if (byIdSnap.exists) {
        itemData = byIdSnap.data();
        whStockQty = Number(itemData?.quantity || 0);
        stockItemName = itemData?.item_name || "";
      } else {
        const skuSnap = await tx.get(whItemsColl.where("sku_code", "==", itId).limit(1));
        if (!skuSnap.empty) {
          whStockRef = skuSnap.docs[0].ref;
          itemData = skuSnap.docs[0].data();
          whStockQty = Number(itemData?.quantity || 0);
          stockItemName = itemData?.item_name || "";
        }
      }
      assertAvailable(itemData, qty, stockItemName || itId);
      assertLotsAllowed(itemData, lots);
      mismatchCtx.itemId = whStockRef.id;
      const lotCtx = await readLotOutCtx(tx, adminDb, company_code, whId, whStockRef.id, itemData);

      let resolvedPoId = poId;
      if (!resolvedPoId && inbId) {
        const inbSnap = await tx.get(companyRef.collection("InboundOrders").doc(inbId));
        if (inbSnap.exists) resolvedPoId = inbSnap.data()?.order_id;
      }
      let poData: any = null, poItemsSnap: any = null;
      if (resolvedPoId) {
        const pRef = companyRef.collection("PurchaseOrders").doc(resolvedPoId);
        const pSnap = await tx.get(pRef);
        if (pSnap.exists) poData = pSnap.data();
        poItemsSnap = await tx.get(pRef.collection("Items"));
      }
      const branchUid = docBranchUid({ actor: actorBranch, source: poData });

      const supplierId = poData?.supplier_id || poData?.vendor_id || (void 0);
      const { unitPrice, itemName } = getPoPrice(poItemsSnap, poData, itId);
      const amount = unitPrice != null ? Math.round(qty * unitPrice) : (void 0);

      const capResult = await checkReturnJournalCap(tx, companyRef, { inbId, poId: resolvedPoId, amount });
      let journalSkippedReason: string | undefined;
      if (unitPrice == null) journalSkippedReason = "NO_UNIT_PRICE";
      else if (!capResult.allowed) journalSkippedReason = capResult.reason;

      if (!journalSkippedReason && capResult.allowed && unitPrice != null && amount && amount > 0) {
        await assertMonthOpen(adminDb, company_code, toKstDateString(), tx);
      }

      applyStockChangeInTx(tx, stockBuffer, {
        itemRef: whStockRef, item: itemData, fallbackName: stockItemName || itemName,
        prevQty: whStockQty, nextQty: whStockQty - qty, itemExtra: { updated_at: FieldValue.serverTimestamp() },
        itRef: companyRef.collection("Inventory_Transactions").doc(),
        itDoc: {
          company_code, item_id: itId, item_name: stockItemName || itemName || "", list_id: whId, type: "OUT",
          quantity: qty, previous_quantity: whStockQty, new_quantity: whStockQty - qty,
          created_at: FieldValue.serverTimestamp(), created_by: uid, memo: "입고 후 반품", branch_uid: branchUid,
        },
        lotPurpose: 'SUPPLIER_RETURN', lotPlan, lotCtx, actor: { uid, role: userRole },
        lotRef: inbId ? { inbound_id: inbId } : undefined,
      });

      let pRes: ReturnType<typeof buildReturnPayable> | null = null, jRef: any = null;
      if (!journalSkippedReason && capResult.allowed && unitPrice != null && amount && amount > 0) {
        jRef = companyRef.collection("JournalEntries").doc();
        pRes = buildReturnPayable({
          returnId: returnRef.id, poId: resolvedPoId, inboundId: inbId, amount, supplierId,
          supplierName: poData?.supplier_name, branchId: poData?.branch_id, journalId: jRef.id, uid,
        });
      }

      const retDoc = stripUndefined({
        return_type: "POST_RECEIPT", status: "COMPLETED", source_inbound: inbId || null,
        order_id: resolvedPoId || null, item_id: itId, qty, reason: reason || "입고 후 반품",
        warehouse_id: whId, processed_by: uid, processed_at: new Date().toISOString(),
        created_at: new Date().toISOString(), supplier_id: supplierId,
        unit_price: unitPrice ?? null, amount,
        journal_skipped_reason: journalSkippedReason,
        ledger_skipped_reason: pRes && 'skipped' in pRes ? pRes.skipped : undefined,
        branch_uid: branchUid,
      });
      tx.set(returnRef, retDoc);

      if (pRes && 'data' in pRes && jRef) {
        recordReturnJournal(jRef, tx, uid, returnRef.id, `입고 후 반품 전표 (${returnRef.id})`, amount || 0, entryStatus, inbId, resolvedPoId, branchUid);
        tx.set(companyRef.collection("supplierPayables").doc(pRes.id), pRes.data);
      }
    }), mismatchCtx);
    return NextResponse.json({ success: true, returnId: returnRef.id });
  } catch (error: any) {
    if (error instanceof AccountingMonthLockedError || error?.code === 'ACCOUNTING_MONTH_LOCKED') {
      return NextResponse.json({ error: `${error.month || ''}은 회계 마감된 달입니다`, code: 'ACCOUNTING_MONTH_LOCKED' }, { status: 409 });
    }
    const s = error?.status ?? error?.statusCode;
    if (typeof s === "number" && s >= 400 && s <= 599) return NextResponse.json({ error: error.message || "입고 후 반품 처리 실패", code: error.code }, { status: s });
    return NextResponse.json({ error: "서버 내부 오류가 발생했습니다." }, { status: 500 });
  }
}
