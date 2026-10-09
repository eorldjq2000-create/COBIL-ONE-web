import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { createStockTxBuffer, applyStockChangeInTx } from "@/lib/inventory/applyStockChange";
import { docBranchUid, resolveActorBranchUid } from "@/lib/branch/docBranch";
import { adjustQcHoldInTx } from "@/lib/qms/qcHoldSync";
import { assertLotsAllowed, readLotOutCtx, lotPlanFromBody } from "@/lib/inventory/lots/wireLotOut";
import { withLotMismatchMark } from "@/lib/inventory/lots/lotMismatch";
import type { ScmActionContext } from "./types";

interface AuditWarning {
  item_id: string; item_name: string; previous_hold: number; new_hold: number; code: string; message?: string;
}

const isValidPhysicalQty = (q: unknown): q is number => typeof q === "number" && !isNaN(q) && Number.isFinite(q) && q >= 0;
const isValidHoldQty = (h: unknown, p: number) => h === undefined || h === null || (typeof h === "number" && Number.isInteger(h) && h >= 0 && h <= p);

function applySingleAuditItem(params: {
  transaction: any; stockBuffer: any; companyRef: any; company_code: string;
  it: { item_id: string; list_id: string; physical_qty: number; hold_qty_counted?: number; lots?: any };
  itemData: any; uid: string; userName: string; auditDraftId: string; branchUid: string; warnings: AuditWarning[];
  lotCtx?: any; userRole?: string;
}) {
  const { transaction, stockBuffer, companyRef, company_code, it, itemData, uid, userName, auditDraftId, branchUid, warnings, lotCtx, userRole } = params;
  if (!isValidPhysicalQty(it.physical_qty)) throw Object.assign(new Error("400 INVALID_PHYSICAL_QTY"), { status: 400 });
  const hasHold = it.hold_qty_counted !== undefined && it.hold_qty_counted !== null;
  if (hasHold && !isValidHoldQty(it.hold_qty_counted, it.physical_qty)) throw Object.assign(new Error("400 INVALID_HOLD_QTY"), { status: 400 });

  const currentQty = Number(itemData.quantity ?? 0);
  const itemRef = companyRef.collection("Lists").doc(it.list_id).collection("Items").doc(it.item_id);
  const hold = Number(itemData.qc_hold_qty || 0);
  const phys = it.physical_qty;
  let isHoldAdjusted = false;
  let [adjFrom, adjTo] = [hold, hold];

  if (hasHold) {
    const targetHold = it.hold_qty_counted!;
    const delta = targetHold - hold;
    if (delta !== 0) {
      adjustQcHoldInTx(transaction, itemRef, delta, hold);
      warnings.push({ item_id: it.item_id, item_name: itemData.item_name || it.item_id, previous_hold: hold, new_hold: targetHold, code: 'QC_HOLD_SET_BY_AUDIT', message: '품질 화면의 보류 LOT 확인 필요' });
      isHoldAdjusted = true;
      [adjFrom, adjTo] = [hold, targetHold];
    }
  } else if (phys < hold) {
    adjustQcHoldInTx(transaction, itemRef, phys - hold, hold);
    warnings.push({ item_id: it.item_id, item_name: itemData.item_name || it.item_id, previous_hold: hold, new_hold: phys, code: 'QC_HOLD_REDUCED_BY_AUDIT', message: '품질 화면의 보류 LOT 확인 필요' });
    isHoldAdjusted = true;
    [adjFrom, adjTo] = [hold, phys];
  }

  const hasDiff = it.physical_qty !== currentQty;
  const diff = Math.abs(it.physical_qty - currentQty);
  const hasHistory = hasDiff || isHoldAdjusted;
  const txRef = hasHistory ? companyRef.collection("Inventory_Transactions").doc() : undefined;
  const itDoc = hasHistory ? {
    company_code, item_id: it.item_id, item_name: itemData.item_name || it.item_id,
    list_id: it.list_id, type: hasDiff ? (it.physical_qty > currentQty ? "IN" : "OUT") : "ADJUST",
    quantity: hasDiff ? diff : 0, previous_quantity: currentQty, new_quantity: it.physical_qty,
    created_at: FieldValue.serverTimestamp(), created_by: uid, user_name: userName, memo: "재고 실사 반영",
    reason_code: hasDiff ? "AUDIT_DIFF" : (hasHold ? "AUDIT_HOLD_SET" : "AUDIT_HOLD_REDUCE"),
    audit_draft_id: auditDraftId, branch_uid: branchUid,
    ...(isHoldAdjusted ? { qc_hold_adjusted: { from: adjFrom, to: adjTo } } : {}),
  } : undefined;

  const isDec = it.physical_qty < currentQty;
  applyStockChangeInTx(transaction, stockBuffer, {
    itemRef, item: itemData, prevQty: currentQty, nextQty: it.physical_qty,
    inbound: it.physical_qty > currentQty ? { qty: it.physical_qty - currentQty, unitCost: null } : undefined,
    itemExtra: { updated_at: new Date().toISOString() }, itRef: txRef, itDoc,
    ...(isDec ? { lotPurpose: 'AUDIT', lotPlan: lotPlanFromBody(it.lots, it), lotCtx, actor: { uid, role: userRole || 'staff' } } : {}),
  });
}

async function readAuditLots(tx: any, db: any, cc: string, items: any[], snaps: any[]) {
  const map = new Map<string, any>();
  for (let i = 0; i < items.length; i++) {
    const it = items[i], d = snaps[i].data() || {};
    assertLotsAllowed(d, it.lots);
    if (it.physical_qty < Number(d.quantity ?? 0)) map.set(it.item_id, await readLotOutCtx(tx, db, cc, it.list_id, it.item_id, d));
  }
  return map;
}

export async function handleAuditInventory(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  const { auditData, items = [] } = payload;
  const { branch_uid: _clientBranchUid, ...safeAuditData } = auditData || {};
  const auditRef = companyRef.collection("InventoryAuditDrafts").doc();

  if (!Array.isArray(items) || items.length === 0) return NextResponse.json({ error: "실사 대상 품목이 없습니다." }, { status: 400 });

  for (const it of items) {
    if (!it || typeof it.item_id !== "string" || !it.item_id.trim() || typeof it.list_id !== "string" || !it.list_id.trim() || !isValidPhysicalQty(it.physical_qty)) {
      return NextResponse.json({ error: "유효하지 않은 품목 또는 실사 수량입니다." }, { status: 400 });
    }
    if (it.hold_qty_counted !== undefined && it.hold_qty_counted !== null && !isValidHoldQty(it.hold_qty_counted, it.physical_qty)) {
      return NextResponse.json({ error: "INVALID_HOLD_QTY" }, { status: 400 });
    }
  }

  const actorBranch = (context as any).actorBranchUid ?? (await resolveActorBranchUid(adminDb, company_code, uid));
  let finalStatus = "COMPLETED";
  let totalLossAmount = 0;
  const warnings: AuditWarning[] = [];
  const mismatchCtx = { db: adminDb, cc: company_code, listId: '', itemId: '' };

  await withLotMismatchMark(() => adminDb.runTransaction(async (transaction: any) => {
    const stockBuffer = createStockTxBuffer();
    const itemRefs = items.map((it: any) => companyRef.collection("Lists").doc(it.list_id).collection("Items").doc(it.item_id));
    const itemSnaps = await Promise.all(itemRefs.map((ref: any) => transaction.get(ref)));

    for (let i = 0; i < itemSnaps.length; i++) {
      if (!itemSnaps[i].exists) throw Object.assign(new Error(`품목을 찾을 수 없습니다: ${items[i].item_id}`), { status: 404 });
    }

    const lotCtxMap = await readAuditLots(transaction, adminDb, company_code, items, itemSnaps);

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
        mismatchCtx.listId = itemDetails[i].list_id; mismatchCtx.itemId = itemDetails[i].item_id;
        applySingleAuditItem({
          transaction, stockBuffer, companyRef, company_code, it: itemDetails[i], itemData: itemSnaps[i].data() || {},
          uid, userName: "시스템 (실사 자동반영)", auditDraftId: auditRef.id, branchUid: actorBranch, warnings,
          lotCtx: lotCtxMap.get(itemDetails[i].item_id), userRole: (context as any).userData?.role || 'staff',
        });
      }
    }
  }), mismatchCtx);

  return NextResponse.json({ success: true, status: finalStatus, totalLossAmount, warnings });
}

export async function handleCfoResolveAudit(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid } = context;
  const { draftId } = payload;
  const draftRef = companyRef.collection("InventoryAuditDrafts").doc(draftId);
  const actorBranch = (context as any).actorBranchUid ?? (await resolveActorBranchUid(adminDb, context.company_code, uid));
  const warnings: AuditWarning[] = [];
  const mismatchCtx = { db: adminDb, cc: context.company_code || '', listId: '', itemId: '' };

  await withLotMismatchMark(() => adminDb.runTransaction(async (transaction: any) => {
    const stockBuffer = createStockTxBuffer();
    const draftSnap = await transaction.get(draftRef);
    if (!draftSnap.exists) throw Object.assign(new Error("Draft not found"), { status: 404 });
    const draftData = draftSnap.data()!;
    if (draftData.status !== "PENDING_CFO") throw Object.assign(new Error("409 Conflict: 이미 처리된 감사 초안입니다."), { status: 409 });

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

    const lotCtxMap = await readAuditLots(transaction, adminDb, context.company_code || draftData.company_code, draftItems, itemSnaps);

    transaction.update(draftRef, { status: "COMPLETED", approved_by: uid, approved_at: new Date().toISOString() });
    for (let i = 0; i < draftItems.length; i++) {
      mismatchCtx.listId = draftItems[i].list_id; mismatchCtx.itemId = draftItems[i].item_id;
      applySingleAuditItem({
        transaction, stockBuffer, companyRef, company_code: context.company_code || draftData.company_code,
        it: draftItems[i], itemData: itemSnaps[i].data() || {}, uid, userName: "CFO 승인자", auditDraftId: draftId,
        branchUid: docBranchUid({ actor: { branch_uid: actorBranch }, source: draftData }), warnings,
        lotCtx: lotCtxMap.get(draftItems[i].item_id), userRole: (context as any).userData?.role || 'staff',
      });
    }
  }), mismatchCtx);

  return NextResponse.json({ success: true, warnings });
}
