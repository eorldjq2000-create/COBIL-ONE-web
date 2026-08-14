import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { processConfirmShipment } from "@/lib/db/processConfirmShipment";
import type { ScmActionContext } from "./types";

export async function handleAuditInventory(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  {
        const { auditData, items } = payload;
        const auditRef = companyRef.collection("InventoryAuditDrafts").doc();
        
        let totalLossAmount = 0;
        const itemDetails = [];
  
        if (Array.isArray(items)) {
          for (const it of items) {
            const itemRef = companyRef.collection("Items").doc(it.item_id);
            const itemSnap = await itemRef.get();
            const unitCost = itemSnap.exists ? Number(itemSnap.data()?.price || 0) : 0;
            
            const loss = Math.abs((it.system_qty || 0) - (it.physical_qty || 0)) * unitCost;
            totalLossAmount += loss;
            itemDetails.push({ ...it, loss_amount: loss });
          }
        }
  
        const status = totalLossAmount >= 500000 ? "PENDING_CFO" : "COMPLETED";
  
        await adminDb.runTransaction(async (transaction: any) => {
          transaction.set(auditRef, {
            ...auditData,
            status,
            total_loss: totalLossAmount,
            company_code: company_code,
            created_by: uid,
            created_at: new Date().toISOString(),
            items: itemDetails
          });
  
          if (status === "COMPLETED") {
            for (const it of itemDetails) {
              const itemRef = companyRef.collection("Items").doc(it.item_id);
              transaction.update(itemRef, {
                quantity: it.physical_qty,
                updated_at: new Date().toISOString()
              });
            }
          }
        });
  
        return NextResponse.json({ success: true, status, totalLossAmount });
      }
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
