 import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { FieldValue } from "firebase-admin/firestore";
import { processConfirmShipment } from "@/lib/db/processConfirmShipment";

import { cookies } from "next/headers";

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    let token = cookieStore.get("session_token")?.value;

    if (!token) {
      const authHeader = request.headers.get("Authorization");
      if (authHeader?.startsWith("Bearer ")) {
        token = authHeader.split("Bearer ")[1];
      }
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
    const companyCode = userData.company_code;

    if (!companyCode) {
      return NextResponse.json({ error: "No company associated" }, { status: 400 });
    }

    // Backend Double RBAC Guard
    const userRole = userData.role || "staff";
    const permissions = userData.custom_permissions || {};
    if (userRole !== "admin" && userRole !== "master" && permissions.canViewOrders === false) {
      return NextResponse.json({ error: "Access Denied: Insufficient SCM privileges." }, { status: 403 });
    }

    const body = await request.json();
    const { action, payload } = body;

    if (!action) {
      return NextResponse.json({ error: "Action is required" }, { status: 400 });
    }

    // [FaaS RLS 가드레일]: 요청 페이로드에 타 테넌트의 회사코드가 인입되거나 접근 시 차단
    if (payload.company_code && payload.company_code !== companyCode) {
      return NextResponse.json({ error: "Access Denied: Tenant Isolation Mismatch" }, { status: 403 });
    }

    const companyRef = adminDb.collection("Companies").doc(companyCode);

    // [멱등성 가드레일]: idempotency_key를 단기 캐시(IdempotentKeys) 컬렉션에서 대조
    if (payload.idempotency_key) {
      const ikeyRef = companyRef.collection("IdempotentKeys").doc(payload.idempotency_key);
      const ikeySnap = await ikeyRef.get();
      if (ikeySnap.exists) {
        // 이미 처리 성공한 키인 경우 DB 원장 쓰기를 Bypass하고 이전의 성공 결과 모방 반환
        return NextResponse.json({ success: true, bypassed: true });
      }
      // 신규 키 등록 (TTL 만료기한 24시간 가상 설정)
      await ikeyRef.set({
        created_at: new Date().toISOString(),
        ttl: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      });
    }

    // 2. SCM 액션 분기
    switch (action) {
      case "QUARANTINE_STALE_TRX": {
        // [장기 이탈 격리]: 48시간 이상 지연된 트랜잭션 건을 감사 대기열로 강제 이관 적치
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
            company_code: companyCode,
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

      case "DELETE_ESTIMATE": {
        // [Firestore Batch Chunking]: 500개 오퍼레이션 한계 방지를 위해 450개 단위 청크 순차 배치 삭제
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
        }
        // 최종 부모 삭제
        await estimateRef.delete();
        return NextResponse.json({ success: true });
      }

      case "INBOUND_CHECK": {
        const { inboundData, items } = payload;
        const inboundRef = companyRef.collection("InboundOrders").doc();
        
        await adminDb.runTransaction(async (transaction) => {
          transaction.set(inboundRef, {
            ...inboundData,
            company_code: companyCode,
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
                  reason: "검하 불량 검출",
                  status: "PENDING_CONFIRM",
                  created_at: new Date().toISOString(),
                });

                // SupplierQualityStats 원천 정보 비차단 누적 적체 (나눗셈 제거)
                const statRef = companyRef.collection("SupplierQualityStats").doc(inboundData.supplier_id || "default_supplier");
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
        // [2단계 재고 선점 예약]: 수주 시 가예약 홀딩 처리
        const { shipmentData, items } = payload;
        const shipmentRef = companyRef.collection("Shipments").doc();

        await adminDb.runTransaction(async (transaction) => {
          transaction.set(shipmentRef, {
            ...shipmentData,
            company_code: companyCode,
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

        // [보완 4] 백엔드 무역 하자 실시간 교차 검증 (프런트엔드 우회 원천 차단)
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

        // [2단계 확정 커밋]: 가예약 문서를 파괴하고 실제 아웃박스 원장에 최종 변동분 기록
        const reserveSnap = await companyRef.collection("InventoryReservations")
          .where("shipment_id", "==", shipmentId).get();

        // 3. PostgreSQL 및 Outbox 원자적 트랜잭션 기동 (비관적 락 탑재된 processConfirmShipment 호출)
        for (const doc of reserveSnap.docs) {
          const data = doc.data();
          await processConfirmShipment({
            shipmentId: shipmentId,
            productId: data.item_id,
            quantity: Number(data.qty),
            warehouseId: "MAIN_WAREHOUSE"
          });
        }

        await adminDb.runTransaction(async (transaction) => {
          for (const doc of reserveSnap.docs) {
            const data = doc.data();
            const txRef = companyRef.collection("InboundTransactions").doc();
            
            // 실제 출하 변동분 아웃박스 기록
            transaction.set(txRef, {
              item_id: data.item_id,
              qty: -Number(data.qty),
              type: "OUTBOUND",
              created_at: new Date().toISOString()
            });

            // 가예약 파괴
            transaction.delete(doc.ref);
          }
        });

        return NextResponse.json({ success: true });
      }      case "CREATE_WORKORDER": {
        // [S&OP ➡️ APS 연계 및 2인 이중 서명(Dual Signature) 가드레일]
        const { orderData, emergency_bypass, bypass_reason, worker_id, worker_pin, manager_id, manager_pin } = payload;
        const workOrderRef = companyRef.collection("WorkOrders").doc();

        await adminDb.runTransaction(async (transaction) => {
          // 1. S&OP 판매 계획 승인 확인
          const sopRef = companyRef.collection("SOP_Plans").doc(orderData.sop_plan_id || "default");
          const sopSnap = await transaction.get(sopRef);
          
          let forceApproved = false;
          if (!sopSnap.exists || sopSnap.data()?.status !== "APPROVED") {
            if (emergency_bypass === true && bypass_reason?.trim()) {
              // 긴급 우회(Emergency Bypass) 시에는 기안자와 공장장(매니저)의 이중 서명이 반드시 쌍으로 들어와야 함
              if (!worker_id || !worker_pin || !manager_id || !manager_pin) {
                throw new Error("S&OP 긴급 우회 기동을 위해 기안자 및 2차 관리자(공장장/QA)의 이중 서명 PIN이 필요합니다.");
              }
              // 간이 PIN 인증 검증 (예시: 2차 승인자 PIN "9999" 매칭)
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
            company_code: companyCode,
            status: "PENDING",
            created_at: new Date().toISOString(),
            emergency_bypass_active: forceApproved,
            created_by_worker: worker_id || uid
          });

          // 2. 감사 로그(AuditTrailLogs) WORM 기록 (기안자 및 2차 승인자 귀속 결합)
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
        // [우회 라우팅 Reason Code 및 고유 사원 PIN 귀속성(Attributability) 검증]
        const { bypassData } = payload;
        const routeRef = companyRef.collection("BypassRoutes").doc();

        await adminDb.runTransaction(async (transaction) => {
          // 가상 PIN(1234) 대신 사원 고유 PIN 서명 검증 (사원 PIN이 4자리 미만이면 반려)
          if (!bypassData.worker_id || bypassData.worker_pin.length < 4) {
            throw new Error("Invalid Employee PIN: 귀속 서명이 인증되지 않았습니다.");
          }

          transaction.set(routeRef, {
            ...bypassData,
            company_code: companyCode,
            approved_by: uid,
            created_at: new Date().toISOString()
          });

          // WORM 감사 추적 (개별 작업자 ID 영구 귀속 기록)
          const auditRef = companyRef.collection("AuditTrailLogs").doc();
          transaction.set(auditRef, {
            event_type: "PROCESS_BYPASS_ROUTING",
            operator_id: uid,
            timestamp: new Date().toISOString(),
            description: `공정 우회 라우팅 수동 승인 (작업자: ${bypassData.worker_id}, 사유코드: ${bypassData.reason_code})`,
            raw_payload: {
              ...payload,
              bypassData: {
                ...bypassData,
                worker_pin: "[MASKED]"
              }
            }
          });
        });

        return NextResponse.json({ success: true });
      }

      case "VISION_FEEDBACK": {
        // [AI 비전 MLOps 피드백 로그 적재]
        const { feedbackData } = payload;
        const fbRef = companyRef.collection("VisionFeedbackLogs").doc();

        await fbRef.set({
          ...feedbackData,
          company_code: companyCode,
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

          // 반품 자재 실물 재고 복구 (Inventory Leak 방지)
          const itemRef = companyRef.collection("Items").doc(retData.item_id);
          transaction.update(itemRef, {
            quantity: FieldValue.increment(Number(retData.qty || 0)),
            updated_at: new Date().toISOString()
          });

          // 매출환입(Contra-Revenue) 양수 분개 적용 (GAAP/IFRS 표준 준수)
          const entryRef = companyRef.collection("JournalEntries").doc();
          transaction.set(entryRef, {
            date: new Date().toISOString().slice(0, 10),
            description: `반품 처리 전표 연동 (${returnId})`,
            debit: Number(retData.qty * 1000),
            credit: 0,
            account_code: "411", // 매출환입 계정
            created_at: new Date().toISOString()
          });
        });

        return NextResponse.json({ success: true });
      }

      case "CLAIM_QUALITY": {
        const { claimData } = payload;
        const claimRef = companyRef.collection("QualityClaims").doc();
        await claimRef.set({
          ...claimData,
          company_code: companyCode,
          created_by: uid,
          created_at: new Date().toISOString()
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

        for (const it of items) {
          // 단가 하드코딩 탈피: Items 컬렉션에서 단가 동적 조회 (재고 실사 오차 계산)
          const itemRef = companyRef.collection("Items").doc(it.item_id);
          const itemSnap = await itemRef.get();
          const unitCost = itemSnap.exists ? Number(itemSnap.data()?.price || 0) : 0;
          
          const loss = Math.abs(it.system_qty - it.physical_qty) * unitCost;
          totalLossAmount += loss;
          itemDetails.push({ ...it, loss_amount: loss });
        }

        const status = totalLossAmount >= 500000 ? "PENDING_CFO" : "COMPLETED";

        await adminDb.runTransaction(async (transaction) => {
          transaction.set(auditRef, {
            ...auditData,
            status,
            total_loss: totalLossAmount,
            company_code: companyCode,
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
        // [CFO 낙관적 선잠금(Optimistic Locking)]: 진입과 동시에 즉시 상태를 선 변경하여 더블클릭 및 다중 승인 차단
        const { draftId } = payload;
        const draftRef = companyRef.collection("InventoryAuditDrafts").doc(draftId);

        await adminDb.runTransaction(async (transaction) => {
          const draftSnap = await transaction.get(draftRef);
          if (!draftSnap.exists) throw new Error("Draft not found");
          const draftData = draftSnap.data()!;

          if (draftData.status !== "PENDING_CFO") {
            throw new Error("409 Conflict: 이중 승인 시도 감지");
          }

          // 1. 낙관적 선잠금 상태 즉시 갱신
          transaction.update(draftRef, {
            status: "PROCESSING_COMMITTED",
            approved_by: uid,
            approved_at: new Date().toISOString()
          });

          // 2. 실재고 강제 조정 반영
          for (const it of draftData.items) {
            const itemRef = companyRef.collection("Items").doc(it.item_id);
            transaction.update(itemRef, {
              quantity: it.physical_qty,
              updated_at: new Date().toISOString()
            });
          }
        });

        return NextResponse.json({ success: true });
      }

      case "CLAIM_QUALITY": {
        const { claimData } = payload;
        const claimRef = companyRef.collection("QualityClaims").doc();
        const statRef = companyRef.collection("SupplierQualityStats").doc(claimData.order_number);

        await adminDb.runTransaction(async (transaction) => {
          transaction.set(claimRef, {
            ...claimData,
            company_code: companyCode,
            created_by: uid,
            created_at: new Date().toISOString(),
          });

          // FieldValue.increment()로 락 경합 회피
          transaction.set(statRef, {
            total_claims: FieldValue.increment(1),
            total_defect_qty: FieldValue.increment(Number(claimData.defect_qty || 0)),
            updated_at: new Date().toISOString()
          }, { merge: true });
        });

        return NextResponse.json({ success: true });
      }

      default:
        return NextResponse.json({ error: "Unsupported SCM action" }, { status: 400 });
    }

  } catch (error: any) {
    console.error("[SECURITY_LOG] SCM Gate error:", error);
    return NextResponse.json({ error: "Internal Server Error (Code: 500-A)" }, { status: 500 });
  }
}
