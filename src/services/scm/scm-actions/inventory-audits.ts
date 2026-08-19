import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { processConfirmShipment } from "@/lib/db/processConfirmShipment";
import type { ScmActionContext } from "./types";

export async function handleAuditInventory(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  const { auditData, items = [] } = payload;
  const auditRef = companyRef.collection("InventoryAuditDrafts").doc();

  if (!Array.isArray(items) || items.length === 0) {
    return NextResponse.json({ error: "실사 대상 품목이 없습니다." }, { status: 400 });
  }

  let finalStatus = "COMPLETED";
  let totalLossAmount = 0;

  await adminDb.runTransaction(async (transaction: any) => {
    // 1. 트랜잭션 내부에서 모든 품목 참조를 일괄 읽기 (Race Condition 차단)
    const itemRefs = items.map((it: any) => companyRef.collection("Items").doc(it.item_id));
    const itemSnaps = await Promise.all(itemRefs.map((ref: any) => transaction.get(ref)));

    totalLossAmount = 0;
    const itemDetails = [];

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const itemSnap = itemSnaps[i];
      const unitCost = itemSnap.exists ? Number(itemSnap.data()?.price || 0) : 0;

      const loss = Math.abs((it.system_qty || 0) - (it.physical_qty || 0)) * unitCost;
      totalLossAmount += loss;
      itemDetails.push({ ...it, loss_amount: loss });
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
      for (const it of itemDetails) {
        const itemRef = companyRef.collection("Items").doc(it.item_id);
        transaction.update(itemRef, {
          quantity: it.physical_qty,
          updated_at: new Date().toISOString(),
        });
      }
    }
  });

  return NextResponse.json({ success: true, status: finalStatus, totalLossAmount });
}

export async function handleCfoResolveAudit(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  {
        const { draftId } = payload;
        const draftRef = companyRef.collection("InventoryAuditDrafts").doc(draftId);
  
        await adminDb.runTransaction(async (transaction: any) => {
          const draftSnap = await transaction.get(draftRef);
          if (!draftSnap.exists) throw new Error("Draft not found");
          const draftData = draftSnap.data()!;
  
          if (draftData.status !== "PENDING_CFO") {
            throw new Error("409 Conflict: 이중 승인 시도 감지");
          }
  
          transaction.update(draftRef, {
            status: "PROCESSING_COMMITTED",
            approved_by: uid,
            approved_at: new Date().toISOString()
          });
  
          if (Array.isArray(draftData.items)) {
            for (const it of draftData.items) {
              const itemRef = companyRef.collection("Items").doc(it.item_id);
              transaction.update(itemRef, {
                quantity: it.physical_qty,
                updated_at: new Date().toISOString()
              });
            }
          }
        });
  
        return NextResponse.json({ success: true });
      }
}
