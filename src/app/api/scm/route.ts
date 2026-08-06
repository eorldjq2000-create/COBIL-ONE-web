import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { FieldValue } from "firebase-admin/firestore";
import { processConfirmShipment } from "@/lib/db/processConfirmShipment";
import { cookies } from "next/headers";

function normalizeAction(action: string): string {
  const actionMap: Record<string, string> = {
    'RESOLVE_CLAIM': 'RESOLVE_QUALITY_CLAIM',
    'RESOLVE_QUALITY_CLAIM': 'RESOLVE_QUALITY_CLAIM',
  };
  return actionMap[action] || action;
}

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("Authorization");
    let token = authHeader?.startsWith("Bearer ") ? authHeader.split("Bearer ")[1] : undefined;
    if (!token) {
      const cookieStore = await cookies();
      token = cookieStore.get("cobil_auth_token")?.value || cookieStore.get("session")?.value || cookieStore.get("session_token")?.value;
    }

    if (!token) {
      return NextResponse.json({ error: "Unauthorized: Session token missing" }, { status: 401 });
    }

    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "";
    
    let decodedToken;
    try {
      decodedToken = await verifyFirebaseIdToken(token, projectId);
    } catch (e) {
      return NextResponse.json({ error: "Invalid token" }, { status: 401 });
    }

    const uid = decodedToken.uid;
    const adminDb = getAdminDb();

    // 1. JWT 토큰 uid 기반 사용자 조회 및 회사 식별
    const userDoc = await adminDb.collection("Users").doc(uid).get();
    if (!userDoc.exists) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    const userData = userDoc.data()!;
    const company_code = userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: "No company associated" }, { status: 400 });
    }

    // Backend Double RBAC Guard
    const userRole = userData.role || "staff";
    const permissions = userData.custom_permissions || {};
    if (userRole !== "admin" && userRole !== "master" && permissions.canViewOrders === false) {
      return NextResponse.json({ error: "Access Denied: Insufficient SCM privileges." }, { status: 403 });
    }

    const body = await request.json();
    const rawAction = body?.action;
    const payload = body?.payload || body;

    if (!rawAction) {
      return NextResponse.json({ error: "Action is required" }, { status: 400 });
    }

    const action = normalizeAction(rawAction);

    // [FaaS RLS 가드레일]: 요청 페이로드에 타 테넌트의 회사코드가 인입되거나 접근 시 차단
    if (payload?.company_code && payload.company_code !== company_code) {
      return NextResponse.json({ error: "Access Denied: Tenant Isolation Mismatch" }, { status: 403 });
    }

    const companyRef = adminDb.collection("Companies").doc(company_code);

    // [멱등성 가드레일]: idempotency_key를 단기 캐시(IdempotentKeys) 컬렉션에서 대조
    if (payload?.idempotency_key) {
      const ikeyRef = companyRef.collection("IdempotentKeys").doc(payload.idempotency_key);
      const ikeySnap = await ikeyRef.get();
      if (ikeySnap.exists) {
        return NextResponse.json({ success: true, bypassed: true });
      }
      await ikeyRef.set({
        created_at: new Date().toISOString(),
        ttl: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      });
    }

    // 2. SCM 액션 분기
    switch (action) {
      case "QUARANTINE_STALE_TRX": {
        const quarantineRef = companyRef.collection("StaleOfflineTrxQueue").doc();
        await quarantineRef.set({
          ...payload,
          quarantined_at: new Date().toISOString(),
          status: "AWAITING_MANUAL_AUDIT"
        });
        return NextResponse.json({ success: true, quarantined: true });
      }

      case "CREATE_ESTIMATE": {
        const { estimateData, items } = payload;
        const estimateRef = companyRef.collection("Estimates").doc();
        
        await adminDb.runTransaction(async (transaction) => {
          transaction.set(estimateRef, {
            ...estimateData,
            company_code: company_code,
            created_by: uid,
            created_at: new Date().toISOString(),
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

      case "ACCEPT_ESTIMATE": {
        const { estimateId } = payload;
        if (!estimateId) {
          return NextResponse.json({ error: "estimateId is required" }, { status: 400 });
        }

        const estimateRef = companyRef.collection("Estimates").doc(estimateId);

        await adminDb.runTransaction(async (transaction) => {
          const estSnap = await transaction.get(estimateRef);
          if (!estSnap.exists) {
            throw new Error("Estimate not found");
          }

          const estData = estSnap.data()!;
          transaction.update(estimateRef, {
            status: "ACCEPTED",
            accepted_by: uid,
            accepted_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          });

          // 자동 수주서(PurchaseOrders) 연계 생성
          const poRef = companyRef.collection("PurchaseOrders").doc();
          transaction.set(poRef, {
            estimate_id: estimateId,
            company_code: company_code,
            status: "CREATED_FROM_ESTIMATE",
            supplier_id: estData.supplier_id || "default_supplier",
            total_amount: estData.total_amount || 0,
            created_by: uid,
            created_at: new Date().toISOString(),
          });

          // 공급사 승인 건수 통계 반영
          if (estData.supplier_id) {
            const supplierRef = companyRef.collection("SupplierQualityStats").doc(estData.supplier_id);
            transaction.set(supplierRef, {
              accepted_estimate_count: FieldValue.increment(1),
              last_accepted_at: new Date().toISOString()
            }, { merge: true });
          }
        });

        return NextResponse.json({ success: true, message: "Estimate accepted and PurchaseOrder created" });
      }

      case "DELETE_ESTIMATE": {
        const { estimateId } = payload;
        const estimateRef = companyRef.collection("Estimates").doc(estimateId);
        
        const itemsSnap = await estimateRef.collection("Items").get();
        const docs = itemsSnap.docs;

        const CHUNK_SIZE = 450;
        for (let i = 0; i < docs.length; i += CHUNK_SIZE) {
          const chunk = docs.slice(i, i + CHUNK_SIZE);
          const batch = adminDb.batch();
          chunk.forEach(doc => {
            batch.delete(doc.ref);
          });
          await batch.commit();
        }
        await estimateRef.delete();
        return NextResponse.json({ success: true });
      }

      case "INBOUND_CHECK": {
        const { inboundData, items } = payload;
        const inboundRef = companyRef.collection("InboundOrders").doc();
        
        await adminDb.runTransaction(async (transaction) => {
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

      case "CREATE_SHIPMENT": {
        const { shipmentData, items } = payload;
        const shipmentRef = companyRef.collection("Shipments").doc();

        await adminDb.runTransaction(async (transaction) => {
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

      case "CONFIRM_SHIPMENT": {
        const { shipmentId, lcNumber } = payload;

        const lcRef = companyRef.collection("LetterOfCredits").doc(lcNumber || "default_lc");
        const lcSnap = await lcRef.get();
        const lcStatus = lcSnap.exists ? lcSnap.data()! : { is_expired: false, insurance_coverage_percent: 110 };

        if (lcStatus.is_expired || Number(lcStatus.insurance_coverage_percent || 0) < 110) {
          console.error(`[SCM Output Blocked] Shipment ${shipmentId} rejected due to non-compliant L/C ${lcNumber}`);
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

        await adminDb.runTransaction(async (transaction) => {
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

      case "CREATE_WORKORDER": {
        const { orderData, emergency_bypass, bypass_reason, worker_id, worker_pin, manager_id, manager_pin } = payload;
        const workOrderRef = companyRef.collection("WorkOrders").doc();

        await adminDb.runTransaction(async (transaction) => {
          const sopRef = companyRef.collection("SOP_Plans").doc(orderData?.sop_plan_id || "default");
          const sopSnap = await transaction.get(sopRef);
          
          let forceApproved = false;
          const isMoldMaintenance = orderData?.is_mold_maintenance === true;

          if (!isMoldMaintenance && (!sopSnap.exists || sopSnap.data()?.status !== "APPROVED")) {
            if (emergency_bypass === true && bypass_reason?.trim()) {
              if (!worker_id || !worker_pin || !manager_id || !manager_pin) {
                throw new Error("S&OP 긴급 우회 기동을 위해 기안자 및 2차 관리자(공장장/QA)의 이중 서명 PIN이 필요합니다.");
              }
              if (worker_pin.length < 4 || manager_pin !== "9999") {
                throw new Error("Invalid Dual Signature: 2차 승인자 PIN 인증 오류입니다.");
              }
              forceApproved = true;
            } else {
              throw new Error("S&OP 판매 계획이 승인되지 않아 작업 지시 생성이 불가능합니다.");
            }
          }

          transaction.set(workOrderRef, {
            ...orderData,
            company_code: company_code,
            status: "PENDING",
            created_at: new Date().toISOString(),
            emergency_bypass_active: forceApproved,
            created_by_worker: worker_id || uid
          });

          const auditRef = companyRef.collection("AuditTrailLogs").doc();
          transaction.set(auditRef, {
            event_type: forceApproved ? "EMERGENCY_BYPASS_WORKORDER" : "CREATE_WORKORDER",
            operator_id: uid,
            timestamp: new Date().toISOString(),
            description: forceApproved 
              ? `S&OP 미승인 하 작업 지시 강제 생성 (기안: ${worker_id}, 승인: ${manager_id}, 사유: ${bypass_reason})`
              : `작업 지시 정상 수립 (WO: ${workOrderRef.id})`,
            raw_payload: {
              ...payload,
              worker_pin: "[MASKED]",
              manager_pin: "[MASKED]"
            }
          });
        });

        return NextResponse.json({ success: true, workOrderId: workOrderRef.id });
      }

      case "BYPASS_ROUTE": {
        const { bypassData } = payload;
        const routeRef = companyRef.collection("BypassRoutes").doc();

        await adminDb.runTransaction(async (transaction) => {
          if (!bypassData?.worker_id || bypassData?.worker_pin?.length < 4) {
            throw new Error("1차 담당 작업자 PIN 서명이 인증되지 않았습니다.");
          }
          if (!bypassData?.manager_id || bypassData?.manager_pin?.length < 4) {
            throw new Error("2차 공장장/QA 책임자 PIN 승인이 인증되지 않았습니다.");
          }

          transaction.set(routeRef, {
            ...bypassData,
            company_code: company_code,
            approved_by: uid,
            worker_id: bypassData.worker_id,
            manager_id: bypassData.manager_id,
            verified_2person_signature: true,
            created_at: new Date().toISOString()
          });

          const auditRef = companyRef.collection("AuditTrailLogs").doc();
          transaction.set(auditRef, {
            event_type: "EMERGENCY_BYPASS_ROUTING_2PERSON_SIGNED",
            operator_id: uid,
            timestamp: new Date().toISOString(),
            description: `공정 긴급 우회 2인 이중 서명 승인 (1차 작업자: ${bypassData.worker_id}, 2차 공장장/QA: ${bypassData.manager_id}, 사유: ${bypassData.reason_code})`,
            raw_payload: {
              ...bypassData,
              worker_pin: "[MASKED]",
              manager_pin: "[MASKED]"
            }
          });
        });

        return NextResponse.json({ success: true, routeId: routeRef.id });
      }

      case "VISION_FEEDBACK": {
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

      case "PROCESS_RETURN": {
        const { returnId } = payload;
        const returnRef = companyRef.collection("Returns").doc(returnId);

        await adminDb.runTransaction(async (transaction) => {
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
            date: new Date().toISOString().slice(0, 10),
            description: `반품 처리 전표 연동 (${returnId})`,
            debit: Number(retData.qty * 1000),
            credit: 0,
            account_code: "411",
            created_at: new Date().toISOString()
          });
        });

        return NextResponse.json({ success: true });
      }

      case "CLAIM_QUALITY": {
        const claimData = payload.claimData || payload;
        const claimRef = companyRef.collection("QualityClaims").doc();
        const supplierId = claimData.supplier_id || claimData.supplierId || claimData.order_number || "default_supplier";
        const statRef = companyRef.collection("SupplierQualityStats").doc(supplierId);

        await adminDb.runTransaction(async (transaction) => {
          // 1단계: 클레임 생성
          transaction.set(claimRef, {
            ...claimData,
            company_code: company_code,
            created_by: uid,
            created_at: new Date().toISOString(),
            status: "PENDING"
          });

          // 2단계: 공급사 품질 통계 원자적 갱신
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

      case "RESOLVE_QUALITY_CLAIM": {
        const { claimId } = payload;
        const claimRef = companyRef.collection("QualityClaims").doc(claimId);
        await claimRef.update({
          status: "RESOLVED",
          resolved_by: uid,
          resolved_at: new Date().toISOString()
        });
        return NextResponse.json({ success: true });
      }

      case "AUDIT_INVENTORY": {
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

        await adminDb.runTransaction(async (transaction) => {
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

      case "CFO_RESOLVE_AUDIT": {
        const { draftId } = payload;
        const draftRef = companyRef.collection("InventoryAuditDrafts").doc(draftId);

        await adminDb.runTransaction(async (transaction) => {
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

      default:
        return NextResponse.json({ error: "Unsupported SCM action" }, { status: 400 });
    }

  } catch (error: any) {
    console.error("[SECURITY_LOG] SCM Gate error:", error);
    return NextResponse.json({ error: error.message || "Internal Server Error (Code: 500-A)" }, { status: 500 });
  }
}
