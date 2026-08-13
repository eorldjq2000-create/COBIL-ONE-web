 import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const token = authHeader.split("Bearer ")[1];
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "";
    
    let decodedToken;
    try {
      decodedToken = await verifyFirebaseIdToken(token, projectId);
    } catch (e) {
      return NextResponse.json({ error: "Invalid token" }, { status: 401 });
    }

    const uid = decodedToken.uid;
    const adminDb = getAdminDb();
    const userDoc = await adminDb.collection("Users").doc(uid).get();
    if (!userDoc.exists) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    const userData = userDoc.data()!;
    const company_code = userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: "No company associated" }, { status: 400 });
    }

    const body = await request.json();
    const { action, payload } = body;

    const companyRef = adminDb.collection("Companies").doc(company_code);

    switch (action) {
      case "CHECK_VEHICLE_LIMITS": {
        // [① 법인 차량 비용누적 1,200만 원 경보 및 감가상각 800만 원 한도 산출]
        const { vehicleId, costDetail } = payload;
        const vehicleRef = companyRef.collection("Vehicles").doc(vehicleId);
        const snap = await vehicleRef.get();
        if (!snap.exists) {
          return NextResponse.json({ error: "Vehicle not found" }, { status: 404 });
        }
        const vData = snap.data()!;

        // 1. 차량 취득 방식에 따른 연간 감가상각 상당액 자동 연산
        let depAmount = 0;
        const annualPayment = Number(costDetail.annual_payment || 0);

        if (vData.ownership_type === "OWNED") {
          depAmount = Number(vData.acquisition_cost || 0) / 5; // 5년 정액법
        } else if (vData.ownership_type === "LEASE") {
          depAmount = annualPayment - (Number(costDetail.insurance || 0) + Number(costDetail.tax || 0) + Number(costDetail.maintenance || 0));
        } else if (vData.ownership_type === "RENT") {
          depAmount = annualPayment * 0.7; // 총지급 렌트료의 70%
        }

        const accumCost = Number(costDetail.accumulated_cost || 0) + Number(costDetail.new_expense || 0);
        const isCostWarning = accumCost >= 12000000;
        const isDepLimitWarning = depAmount >= 8000000;

        return NextResponse.json({
          success: true,
          accumulated_cost: accumCost,
          calculated_depreciation_equivalent: depAmount,
          isCostWarning, // 1,200만 원 초과 경보 플래그
          isDepLimitWarning, // 800만 원 감가상각 한도 초과 경보 플래그
          notice: isCostWarning ? "경고: 법인 차량 누적 유지비가 1,200만 원을 초과했습니다. 국세청 표준 운행기록부를 반드시 출력 및 작성하십시오." : "정상 범위"
        });
      }

      case "APPROVE_RESIGNATION_AUTO_MIGRATION": {
        // [② 근로자 퇴직 처리 결재 시 계약 모니터링 채권 비차단 자동 이양]
        const { resignationData } = payload; // { employee_id, successor_id }
        const employeeId = resignationData.employee_id;
        const successorId = resignationData.successor_id;

        if (!successorId) {
          return NextResponse.json({ error: "후임자 계정이 지정되지 않아 이양이 불가능합니다." }, { status: 400 });
        }

        // 사직 결재 자체는 차단하지 않고 승인 처리 수행 (근로기준법 14일 의무 청산 준수)
        const resignDocRef = companyRef.collection("Resignations").doc();
        await resignDocRef.set({
          employee_id: employeeId,
          approved_by: uid,
          approved_at: new Date().toISOString(),
          status: "APPROVED"
        });

        // 비동기적 권한 이양 배치 가동 (백그라운드 스레드 모사 실행)
        const contractsQuery = companyRef.collection("Contracts").where("owner_id", "==", employeeId);
        const contractSnap = await contractsQuery.get();

        const batch = adminDb.batch();
        contractSnap.docs.forEach((doc) => {
          batch.update(doc.ref, { 
            owner_id: successorId,
            migrated_at: new Date().toISOString(),
            migrated_by: uid
          });
        });
        await batch.commit();

        // 이양 완료 WORM 감사 로그 영구 기록
        const auditRef = companyRef.collection("AuditTrailLogs").doc();
        await auditRef.set({
          event_type: "RESIGNATION_CONTRACT_MIGRATION",
          operator_id: uid,
          timestamp: new Date().toISOString(),
          description: `사직 승인 완료 및 계약 권한 자동 이양 성공 (퇴사자: ${employeeId} ➡️ 후임자: ${successorId})`,
          raw_payload: payload
        });

        return NextResponse.json({ success: true, migratedCount: contractSnap.size });
      }

      case "AS_PARTS_DEDUCT_PESSIMISTIC_LOCK": {
        // [④ AS 수리 완료 시 Read Committed 격리 수준 하 비관적 락 자재 즉시 차감]
        const { partId, deductQty } = payload;
        
        const partRef = companyRef.collection("InventoryParts").doc(partId);

        // Firestore Transaction (기본적으로 Read Committed 수준 하의 개별 로우 락 비관적 격리 제공)
        await adminDb.runTransaction(async (transaction) => {
          const partSnap = await transaction.get(partRef);
          if (!partSnap.exists) throw new Error("Inventory part not found");
          const pData = partSnap.data()!;

          const currentStock = Number(pData.stock || 0);
          const safetyStock = Number(pData.safety_stock || 10);
          const nextStock = currentStock - Number(deductQty);

          if (nextStock < 0) {
            throw new Error(`자재 부족: 현재고 ${currentStock}개, 요청 수량 ${deductQty}개`);
          }

          // 재고 차감 기록
          transaction.update(partRef, {
            stock: nextStock,
            updated_at: new Date().toISOString()
          });

          // 안전 재고 미달 시 2차 자동 구매 발주 기안(Purchase Order Requisition) 연쇄 트리거
          if (nextStock < safetyStock) {
            const reqRef = companyRef.collection("PurchaseRequisitions").doc();
            transaction.set(reqRef, {
              part_id: partId,
              request_qty: safetyStock * 2,
              status: "AUTO_TRIGGERED",
              created_at: new Date().toISOString(),
              reason: "안전 재고 미달에 따른 실시간 자재 수급 자동 재발주"
            });
          }
        });

        return NextResponse.json({ success: true });
      }

      default:
        return NextResponse.json({ error: "Unsupported collaboration action" }, { status: 400 });
    }

  } catch (error: any) {
    console.error("Collaboration API Gate error:", error);
    return NextResponse.json({ error: error.message || "협업 서버 처리 오류 발생" }, { status: 500 });
  }
}
