import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { processConfirmShipment } from "@/lib/db/processConfirmShipment";
import { calculateItemStatus } from "@/lib/inventory/companyItems";
import type { ScmActionContext } from "./types";

export async function handleAuditInventory(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  const { auditData, items = [] } = payload;
  const auditRef = companyRef.collection("InventoryAuditDrafts").doc();

  if (!Array.isArray(items) || items.length === 0) {
    return NextResponse.json({ error: "실사 대상 품목이 없습니다." }, { status: 400 });
  }

  for (const it of items) {
    if (
      !it ||
      typeof it.item_id !== 'string' ||
      it.item_id.trim() === '' ||
      typeof it.list_id !== 'string' || !it.list_id.trim() ||
      typeof it.physical_qty !== 'number' ||
      !Number.isFinite(it.physical_qty) ||
      it.physical_qty < 0
    ) {
      return NextResponse.json({ error: "유효하지 않은 품목 또는 실사 수량입니다." }, { status: 400 });
    }
  }

  let finalStatus = "COMPLETED";
  let totalLossAmount = 0;

  await adminDb.runTransaction(async (transaction: any) => {
    // 1. 트랜잭션 내부에서 모든 품목 참조를 일괄 읽기 (Race Condition 차단)
    const itemRefs = items.map((it: any) => companyRef.collection("Lists").doc(it.list_id).collection("Items").doc(it.item_id));
    const itemSnaps = await Promise.all(itemRefs.map((ref: any) => transaction.get(ref)));

    for (let i = 0; i < itemSnaps.length; i++) {
      if (!itemSnaps[i].exists) {
        throw Object.assign(new Error(`품목을 찾을 수 없습니다: ${items[i].item_id}`), { status: 404 });
      }
    }

    totalLossAmount = 0;
    const itemDetails = [];

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const itemSnap = itemSnaps[i];
      const itemData = itemSnap.data();
      const rawQty = Number(itemData?.quantity);
      const serverQty = Number.isFinite(rawQty) ? rawQty : 0;
      const unitCost = typeof itemData?.price === 'number' && Number.isFinite(itemData.price)
        ? itemData.price
        : 0;

      const loss = Math.abs(serverQty - it.physical_qty) * unitCost;
      totalLossAmount += loss;
      itemDetails.push({ ...it, system_qty: serverQty, loss_amount: loss });
    }

    finalStatus = totalLossAmount >= 500000 ? "PENDING_CFO" : "COMPLETED";

    // 2. 감사 문서 기록
    transaction.set(auditRef, {
      ...auditData,
      status: finalStatus,
      total_loss: totalLossAmount,
      company_code: company_code,
      created_by: uid,
      created_at: new Date().toISOString(),
      items: itemDetails,
    });

    // 3. 50만 원 미만 자동 승인 시 즉시 재고 반영
    if (finalStatus === "COMPLETED") {
      for (let i = 0; i < itemDetails.length; i++) {
        const it = itemDetails[i];
        const itemData = itemSnaps[i].data() || {};
        const itemRef = companyRef.collection("Lists").doc(it.list_id).collection("Items").doc(it.item_id);
        transaction.update(itemRef, {
          quantity: it.physical_qty,
          status: calculateItemStatus(it.physical_qty, Number(itemData.safety_stock ?? 10)),
          updated_at: new Date().toISOString(),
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

  await adminDb.runTransaction(async (transaction: any) => {
    // 1. 모든 읽기(GET)를 첫 쓰기 이전에 수행
    const draftSnap = await transaction.get(draftRef);
    if (!draftSnap.exists) {
      throw Object.assign(new Error("Draft not found"), { status: 404 });
    }
    const draftData = draftSnap.data()!;

    if (draftData.status !== "PENDING_CFO") {
      throw Object.assign(new Error("409 Conflict: 이미 처리된 감사 초안입니다."), { status: 409 });
    }

    const draftItems = Array.isArray(draftData.items) ? draftData.items : [];
    if (draftItems.some((it: any) => !it.list_id || typeof it.list_id !== 'string' || !it.list_id.trim())) {
      throw Object.assign(
        new Error("409 Conflict: AUDIT_DRAFT_OUTDATED - 옛 형식 실사 초안입니다. 실사를 다시 진행하세요."),
        { status: 409, error: "AUDIT_DRAFT_OUTDATED" }
      );
    }
    const itemRefs = draftItems.map((it: any) => companyRef.collection("Lists").doc(it.list_id).collection("Items").doc(it.item_id));
    const itemSnaps = await Promise.all(itemRefs.map((ref: any) => transaction.get(ref)));

    // 실사 당시 system_qty 와 현재 품목 수량 비교 (그 사이 재고 변동 방어)
    for (let i = 0; i < draftItems.length; i++) {
      const it = draftItems[i];
      const itemSnap = itemSnaps[i];
      const currentQty = itemSnap.exists ? Number(itemSnap.data()?.quantity ?? 0) : 0;
      const expectedQty = Number(it.system_qty ?? 0);
      if (currentQty !== expectedQty) {
        throw Object.assign(
          new Error(`409 Conflict: STOCK_CHANGED_SINCE_AUDIT - 품목(${it.item_id})의 재고가 실사 이후 변경되었습니다. (당시: ${expectedQty}, 현재: ${currentQty})`),
          { status: 409 }
        );
      }
    }

    // 2. 모든 쓰기(UPDATE) 수행
    transaction.update(draftRef, {
      status: "COMPLETED",
      approved_by: uid,
      approved_at: new Date().toISOString(),
    });

    for (let i = 0; i < draftItems.length; i++) {
      const it = draftItems[i];
      const itemData = itemSnaps[i].data() || {};
      const itemRef = companyRef.collection("Lists").doc(it.list_id).collection("Items").doc(it.item_id);
      transaction.update(itemRef, {
        quantity: it.physical_qty,
        status: calculateItemStatus(it.physical_qty, Number(itemData.safety_stock ?? 10)),
        updated_at: new Date().toISOString(),
      });
    }
  });

  return NextResponse.json({ success: true });
}
