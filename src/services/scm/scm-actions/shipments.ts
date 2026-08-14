import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { processConfirmShipment } from "@/lib/db/processConfirmShipment";
import type { ScmActionContext } from "./types";

export async function handleInboundCheck(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  {
        const { inboundData, items } = payload;
        const inboundRef = companyRef.collection("InboundOrders").doc();
        
        await adminDb.runTransaction(async (transaction: any) => {
          transaction.set(inboundRef, {
            ...inboundData,
            company_code: company_code,
            inspected_by: uid,
            created_at: new Date().toISOString(),
          });
  
          if (Array.isArray(items)) {
            items.forEach((item) => {
              const txRef = companyRef.collection("InboundTransactions").doc();
              transaction.set(txRef, {
                item_id: item.item_id,
                qty: Number(item.good_qty || 0),
                type: "INBOUND",
                created_at: new Date().toISOString(),
              });
  
              if (Number(item.defect_qty || 0) > 0) {
                const returnRef = companyRef.collection("Returns").doc();
                transaction.set(returnRef, {
                  source_inbound: inboundRef.id,
                  item_id: item.item_id,
                  qty: item.defect_qty,
                  reason: "검수 불량 검출",
                  status: "PENDING_CONFIRM",
                  created_at: new Date().toISOString(),
                });
  
                const statRef = companyRef.collection("SupplierQualityStats").doc(inboundData?.supplier_id || "default_supplier");
                transaction.set(statRef, {
                  total_claims: FieldValue.increment(1),
                  total_checked_units: FieldValue.increment(Number(item.good_qty || 0) + Number(item.defect_qty || 0)),
                  defective_units: FieldValue.increment(Number(item.defect_qty || 0)),
                  updated_at: new Date().toISOString()
                }, { merge: true });
              }
            });
          }
        });
  
        return NextResponse.json({ success: true, inboundId: inboundRef.id });
      }
}

export async function handleCreateShipment(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  {
        const { shipmentData, items } = payload;
        const shipmentRef = companyRef.collection("Shipments").doc();
  
        await adminDb.runTransaction(async (transaction: any) => {
          transaction.set(shipmentRef, {
            ...shipmentData,
            company_code: company_code,
            created_by: uid,
            created_at: new Date().toISOString(),
            status_history: [
              {
                status: "READY",
                updated_at: new Date().toISOString(),
                processor_id: uid,
              }
            ]
          });
  
          if (Array.isArray(items)) {
            items.forEach((item) => {
              const reserveRef = companyRef.collection("InventoryReservations").doc();
              transaction.set(reserveRef, {
                shipment_id: shipmentRef.id,
                item_id: item.item_id,
                qty: item.qty,
                status: "RESERVED",
                created_at: new Date().toISOString()
              });
            });
          }
        });
  
        return NextResponse.json({ success: true, shipmentId: shipmentRef.id });
      }
}

export async function handleConfirmShipment(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  {
        const { shipmentId, lcNumber } = payload;
  
        const lcRef = companyRef.collection("LetterOfCredits").doc(lcNumber || "default_lc");
        const lcSnap = await lcRef.get();
        const lcStatus = lcSnap.exists ? lcSnap.data()! : { is_expired: false, insurance_coverage_percent: 110 };
  
        if (lcStatus.is_expired || Number(lcStatus.insurance_coverage_percent || 0) < 110) {
          return NextResponse.json(
            { 
              error: "수출 대금 거절 리스크 감지로 인해 출하가 잠금되었습니다.", 
              details: "UCP 600 D-Day 기한 초과 또는 적하보험 가입액 110% 미달 하자 감지." 
            }, 
            { status: 403 }
          );
        }
  
        const reserveSnap = await companyRef.collection("InventoryReservations")
          .where("shipment_id", "==", shipmentId).get();
  
        for (const doc of reserveSnap.docs) {
          const data = doc.data();
          await processConfirmShipment({
            shipmentId: shipmentId,
            productId: data.item_id,
            quantity: Number(data.qty),
            warehouseId: "MAIN_WAREHOUSE",
            company_code: company_code
          });
        }
  
        await adminDb.runTransaction(async (transaction: any) => {
          for (const doc of reserveSnap.docs) {
            const data = doc.data();
            const txRef = companyRef.collection("InboundTransactions").doc();
            
            transaction.set(txRef, {
              item_id: data.item_id,
              qty: -Number(data.qty),
              type: "OUTBOUND",
              created_at: new Date().toISOString()
            });
  
            transaction.delete(doc.ref);
          }
        });
  
        return NextResponse.json({ success: true });
      }
}
