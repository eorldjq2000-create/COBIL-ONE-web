import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { processConfirmShipment } from "@/lib/db/processConfirmShipment";
import { docBranchUid, resolveActorBranchUid } from "@/lib/branch/docBranch";
import type { ScmActionContext } from "./types";

export async function handleQuarantineStaleTrx(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  {
        const quarantineRef = companyRef.collection("StaleOfflineTrxQueue").doc();
        await quarantineRef.set({
          ...payload,
          quarantined_at: new Date().toISOString(),
          status: "AWAITING_MANUAL_AUDIT"
        });
        return NextResponse.json({ success: true, quarantined: true });
      }
}

export async function handleCreateEstimate(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  {
        const { estimateData, items } = payload;
        const branchUid = await resolveActorBranchUid(adminDb, company_code, uid);
        const estimateRef = companyRef.collection("Estimates").doc();
        
        await adminDb.runTransaction(async (transaction: any) => {
          transaction.set(estimateRef, {
            ...estimateData,
            company_code: company_code,
            created_by: uid,
            created_at: new Date().toISOString(),
            branch_uid: branchUid,
          });
  
          if (Array.isArray(items)) {
            items.forEach((item, index) => {
              const itemRef = estimateRef.collection("Items").doc(`item_${index}`);
              transaction.set(itemRef, {
                ...item,
                created_at: new Date().toISOString(),
              });
            });
          }
        });
  
        return NextResponse.json({ success: true, estimateId: estimateRef.id });
      }
}

export async function handleAcceptEstimate(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  try {
    const { estimateId } = payload;
    if (!estimateId) {
      return NextResponse.json({ error: "estimateId is required" }, { status: 400 });
    }

    const actorBranch = await resolveActorBranchUid(adminDb, company_code, uid);
    const estimateRef = companyRef.collection("Estimates").doc(estimateId);

    await adminDb.runTransaction(async (transaction: any) => {
      const estSnap = await transaction.get(estimateRef);
      if (!estSnap.exists) {
        throw Object.assign(new Error("Estimate not found"), { status: 404 });
      }

      const estData = estSnap.data()!;
      if (estData.status === "ACCEPTED") {
        throw Object.assign(new Error("이미 수락된 견적입니다."), { status: 409 });
      }

      transaction.update(estimateRef, {
        status: "ACCEPTED",
        accepted_by: uid,
        accepted_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      const poBranchUid = docBranchUid({ actor: actorBranch, source: estData });
      const poRef = companyRef.collection("PurchaseOrders").doc();
      transaction.set(poRef, {
        estimate_id: estimateId,
        company_code: company_code,
        status: "CREATED_FROM_ESTIMATE",
        supplier_id: estData.supplier_id || "default_supplier",
        total_amount: estData.total_amount || 0,
        created_by: uid,
        created_at: new Date().toISOString(),
        branch_uid: poBranchUid,
      });

      if (estData.supplier_id) {
        const supplierRef = companyRef.collection("SupplierQualityStats").doc(estData.supplier_id);
        transaction.set(supplierRef, {
          accepted_estimate_count: FieldValue.increment(1),
          last_accepted_at: new Date().toISOString()
        }, { merge: true });
      }
    });

    return NextResponse.json({ success: true, message: "Estimate accepted and PurchaseOrder created" });
  } catch (error: any) {
    const rawStatus = error?.status ?? error?.statusCode;
    const isValidStatus =
      typeof rawStatus === "number" &&
      Number.isInteger(rawStatus) &&
      rawStatus >= 400 &&
      rawStatus <= 599;
    if (isValidStatus) {
      return NextResponse.json({ error: error.message || "견적 수락 실패" }, { status: rawStatus });
    }
    return NextResponse.json({ error: "서버 내부 오류가 발생했습니다." }, { status: 500 });
  }
}

export async function handleDeleteEstimate(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  {
        const { estimateId } = payload;
        const estimateRef = companyRef.collection("Estimates").doc(estimateId);
        
        const itemsSnap = await estimateRef.collection("Items").get();
        const docs = itemsSnap.docs;
  
        const CHUNK_SIZE = 450;
        for (let i = 0; i < docs.length; i += CHUNK_SIZE) {
          const chunk = docs.slice(i, i + CHUNK_SIZE);
          const batch = adminDb.batch();
          chunk.forEach((doc: any) => {
            batch.delete(doc.ref);
          });
          await batch.commit();
        }
        await estimateRef.delete();
        return NextResponse.json({ success: true });
      }
}
