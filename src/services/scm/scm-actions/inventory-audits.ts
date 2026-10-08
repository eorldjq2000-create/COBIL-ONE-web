import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { createStockTxBuffer, applyStockChangeInTx } from "@/lib/inventory/applyStockChange";
import { docBranchUid, resolveActorBranchUid } from "@/lib/branch/docBranch";
import type { ScmActionContext } from "./types";

function isValidPhysicalQty(qty: unknown): qty is number {
  return typeof qty === "number" && !isNaN(qty) && Number.isFinite(qty) && qty >= 0;
}

export async function handleAuditInventory(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  const { auditData, items = [] } = payload;
  const { branch_uid: _clientBranchUid, ...safeAuditData } = auditData || {};
  const auditRef = companyRef.collection("InventoryAuditDrafts").doc();

  if (!Array.isArray(items) || items.length === 0) {
    return NextResponse.json({ error: "실사 대상 품목이 없습니다." }, { status: 400 });
  }

  for (const it of items) {
    if (!it || typeof it.item_id !== "string" || !it.item_id.trim() ||
        typeof it.list_id !== "string" || !it.list_id.trim() || !isValidPhysicalQty(it.physical_qty)) {
      return NextResponse.json({ error: "유효하지 않은 품목 또는 실사 수량입니다." }, { status: 400 });
    }
  }

  const actorBranch = (context as any).actorBranchUid ?? (await resolveActorBranchUid(adminDb, company_code, uid));

  let finalStatus = "COMPLETED";
  let totalLossAmount = 0;

  await adminDb.runTransaction(async (transaction: any) => {
    const stockBuffer = createStockTxBuffer();
    const itemRefs = items.map((it: any) => companyRef.collection("Lists").doc(it.list_id).collection("Items").doc(it.item_id));
    const itemSnaps = await Promise.all(itemRefs.map((ref: any) => transaction.get(ref)));

    for (let i = 0; i < itemSnaps.length; i++) {
      if (!itemSnaps[i].exists) throw Object.assign(new Error(`품목을 찾을 수 없습니다: ${items[i].item_id}`), { status: 404 });
    }

    totalLossAmount = 0;
    const itemDetails = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const itemData = itemSnaps[i].data();
      const rawQty = Number(itemData?.quantity);
      const serverQty = Number.isFinite(rawQty) ? rawQty : 0;
      const unitCost = typeof itemData?.price === "number" && Number.isFinite(itemData.price) ? itemData.price : 0;
      const loss = Math.abs(serverQty - it.physical_qty) * unitCost;
      totalLossAmount += loss;
      itemDetails.push({ ...it, system_qty: serverQty, loss_amount: loss });
    }

    finalStatus = totalLossAmount >= 500000 ? "PENDING_CFO" : "COMPLETED";
    transaction.set(auditRef, {
      ...safeAuditData, status: finalStatus, total_loss: totalLossAmount, company_code, created_by: uid,
      created_at: new Date().toISOString(), items: itemDetails, branch_uid: actorBranch,
    });

    if (finalStatus === "COMPLETED") {
      for (let i = 0; i < itemDetails.length; i++) {
        const it = itemDetails[i];
        if (!isValidPhysicalQty(it.physical_qty)) throw Object.assign(new Error("400 INVALID_PHYSICAL_QTY"), { status: 400 });
        const itemData = itemSnaps[i].data() || {};
        const currentQty = Number(itemData.quantity ?? 0);
        const itemRef = companyRef.collection("Lists").doc(it.list_id).collection("Items").doc(it.item_id);
        const hasDiff = it.physical_qty !== currentQty;
        const diff = Math.abs(it.physical_qty - currentQty);
        const txRef = hasDiff ? companyRef.collection("Inventory_Transactions").doc() : undefined;
        const itDoc = hasDiff ? {
          company_code, item_id: it.item_id, item_name: itemData.item_name || it.item_id,
          list_id: it.list_id, type: it.physical_qty > currentQty ? "IN" : "OUT", quantity: diff,
          previous_quantity: currentQty, new_quantity: it.physical_qty,
          created_at: FieldValue.serverTimestamp(), created_by: uid, user_name: "시스템 (실사 자동반영)",
          memo: "재고 실사 반영", reason_code: "AUDIT_DIFF", audit_draft_id: auditRef.id,
          branch_uid: actorBranch,
        } : undefined;

        applyStockChangeInTx(transaction, stockBuffer, {
          itemRef,
          item: itemData,
          prevQty: currentQty,
          nextQty: it.physical_qty,
          inbound: it.physical_qty > currentQty ? { qty: it.physical_qty - currentQty, unitCost: null } : undefined,
          itemExtra: { updated_at: new Date().toISOString() },
          itRef: txRef,
          itDoc,
        });
      }
    }
  });

  return NextResponse.json({ success: true, status: finalStatus, totalLossAmount });
}

export async function handleCfoResolveAudit(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid } = context;
  const { draftId } = payload;
  const draftRef = companyRef.collection("InventoryAuditDrafts").doc(draftId);

  const actorBranch = (context as any).actorBranchUid ?? (await resolveActorBranchUid(adminDb, context.company_code, uid));

  await adminDb.runTransaction(async (transaction: any) => {
    const stockBuffer = createStockTxBuffer();
    const draftSnap = await transaction.get(draftRef);
    if (!draftSnap.exists) throw Object.assign(new Error("Draft not found"), { status: 404 });
    const draftData = draftSnap.data()!;
    if (draftData.status !== "PENDING_CFO") {
      throw Object.assign(new Error("409 Conflict: 이미 처리된 감사 초안입니다."), { status: 409 });
    }

    const draftItems = Array.isArray(draftData.items) ? draftData.items : [];
    if (draftItems.some((it: any) => !it.list_id || typeof it.list_id !== "string" || !it.list_id.trim())) {
      throw Object.assign(new Error("409 Conflict: AUDIT_DRAFT_OUTDATED - 옛 형식 실사 초안입니다. 실사를 다시 진행하세요."), { status: 409, error: "AUDIT_DRAFT_OUTDATED" });
    }
    const itemRefs = draftItems.map((it: any) => companyRef.collection("Lists").doc(it.list_id).collection("Items").doc(it.item_id));
    const itemSnaps = await Promise.all(itemRefs.map((ref: any) => transaction.get(ref)));

    for (let i = 0; i < draftItems.length; i++) {
      const it = draftItems[i];
      const itemSnap = itemSnaps[i];
      const currentQty = itemSnap.exists ? Number(itemSnap.data()?.quantity ?? 0) : 0;
      const expectedQty = Number(it.system_qty ?? 0);
      if (currentQty !== expectedQty) {
        throw Object.assign(new Error(`409 Conflict: STOCK_CHANGED_SINCE_AUDIT - 품목(${it.item_id})의 재고가 실사 이후 변경되었습니다.`), { status: 409 });
      }
    }

    transaction.update(draftRef, {
      status: "COMPLETED", approved_by: uid, approved_at: new Date().toISOString(),
    });

    for (let i = 0; i < draftItems.length; i++) {
      const it = draftItems[i];
      if (!isValidPhysicalQty(it.physical_qty)) throw Object.assign(new Error("400 INVALID_PHYSICAL_QTY"), { status: 400 });
      const itemData = itemSnaps[i].data() || {};
      const currentQty = Number(itemData.quantity ?? 0);
      const itemRef = companyRef.collection("Lists").doc(it.list_id).collection("Items").doc(it.item_id);
      const hasDiff = it.physical_qty !== currentQty;
      const diff = Math.abs(it.physical_qty - currentQty);
      const txRef = hasDiff ? companyRef.collection("Inventory_Transactions").doc() : undefined;
      const itDoc = hasDiff ? {
        company_code: context.company_code || draftData.company_code,
        item_id: it.item_id, item_name: itemData.item_name || it.item_id,
        list_id: it.list_id, type: it.physical_qty > currentQty ? "IN" : "OUT", quantity: diff,
        previous_quantity: currentQty, new_quantity: it.physical_qty,
        created_at: FieldValue.serverTimestamp(), created_by: uid, user_name: "CFO 승인자",
        memo: "재고 실사 반영", reason_code: "AUDIT_DIFF", audit_draft_id: draftId,
        branch_uid: docBranchUid({ actor: { branch_uid: actorBranch }, source: draftData }),
      } : undefined;

      applyStockChangeInTx(transaction, stockBuffer, {
        itemRef,
        item: itemData,
        prevQty: currentQty,
        nextQty: it.physical_qty,
        inbound: it.physical_qty > currentQty ? { qty: it.physical_qty - currentQty, unitCost: null } : undefined,
        itemExtra: { updated_at: new Date().toISOString() },
        itRef: txRef,
        itDoc,
      });
    }
  });

  return NextResponse.json({ success: true });
}
