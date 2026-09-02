import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { processConfirmShipment } from "@/lib/db/processConfirmShipment";
import { toKstDateString } from "@/lib/kst";
import type { ScmActionContext } from "./types";

export async function handleVisionFeedback(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  {
        const { feedbackData } = payload;
        const fbRef = companyRef.collection("VisionFeedbackLogs").doc();
  
        await fbRef.set({
          ...feedbackData,
          company_code: company_code,
          operator_id: uid,
          created_at: new Date().toISOString()
        });
  
        return NextResponse.json({ success: true });
      }
}

export async function handleProcessReturn(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  {
        const { returnId } = payload;
        const returnRef = companyRef.collection("Returns").doc(returnId);
  
        await adminDb.runTransaction(async (transaction: any) => {
          const retSnap = await transaction.get(returnRef);
          if (!retSnap.exists) throw new Error("Return document not found");
          const retData = retSnap.data()!;
  
          transaction.update(returnRef, {
            status: "COMPLETED",
            processed_by: uid,
            processed_at: new Date().toISOString(),
          });
  
          const itemRef = companyRef.collection("Items").doc(retData.item_id);
          transaction.update(itemRef, {
            quantity: FieldValue.increment(Number(retData.qty || 0)),
            updated_at: new Date().toISOString()
          });
  
          const entryRef = companyRef.collection("JournalEntries").doc();
          transaction.set(entryRef, {
            date: toKstDateString(),
            description: `반품 처리 전표 연동 (${returnId})`,
            debit: Number(retData.qty * 1000),
            credit: 0,
            account_code: "411",
            created_at: new Date().toISOString()
          });
        });
  
        return NextResponse.json({ success: true });
      }
}

export async function handleClaimQuality(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  {
        const claimData = payload.claimData || payload;
        const claimRef = companyRef.collection("QualityClaims").doc();
        const supplierId = claimData.supplier_id || claimData.supplierId || claimData.order_number || "default_supplier";
        const statRef = companyRef.collection("SupplierQualityStats").doc(supplierId);
  
        await adminDb.runTransaction(async (transaction: any) => {
          transaction.set(claimRef, {
            ...claimData,
            company_code: company_code,
            created_by: uid,
            created_at: new Date().toISOString(),
            status: "PENDING"
          });
  
          const defectQty = Number(claimData.defect_qty || claimData.quantity || 0);
          transaction.set(statRef, {
            total_claims: FieldValue.increment(1),
            defective_units: FieldValue.increment(defectQty),
            last_claim_date: new Date().toISOString(),
            updated_at: new Date().toISOString()
          }, { merge: true });
        });
  
        return NextResponse.json({ success: true, claimId: claimRef.id });
      }
}

export async function handleResolveQualityClaim(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  {
        const { claimId } = payload;
        const claimRef = companyRef.collection("QualityClaims").doc(claimId);
        await claimRef.update({
          status: "RESOLVED",
          resolved_by: uid,
          resolved_at: new Date().toISOString()
        });
        return NextResponse.json({ success: true });
      }
}
