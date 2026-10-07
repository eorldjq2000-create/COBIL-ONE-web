import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { checkWritePermission } from "@/utils/permissions";
import { docBranchUid } from '@/lib/branch/docBranch';

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const uid = auth.uid;
    const userData = auth.userData;
    const company_code = userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: "No company associated" }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const body = await request.json();
    const { action, payload } = body;
    const companyRef = adminDb.collection("Companies").doc(company_code);

    switch (action) {
      case "CHECK_VEHICLE_LIMITS": {
        const { vehicleId, costDetail } = payload;
        const snap = await companyRef.collection("Vehicles").doc(vehicleId).get();
        if (!snap.exists) return NextResponse.json({ error: "Vehicle not found" }, { status: 404 });
        const vData = snap.data()!;

        let depAmount = 0;
        const annualPayment = Number(costDetail.annual_payment || 0);
        if (vData.ownership_type === "OWNED") depAmount = Number(vData.acquisition_cost || 0) / 5;
        else if (vData.ownership_type === "LEASE") depAmount = annualPayment - (Number(costDetail.insurance || 0) + Number(costDetail.tax || 0) + Number(costDetail.maintenance || 0));
        else if (vData.ownership_type === "RENT") depAmount = annualPayment * 0.7;

        const accumCost = Number(costDetail.accumulated_cost || 0) + Number(costDetail.new_expense || 0);
        const isCostWarning = accumCost >= 12000000;
        const isDepLimitWarning = depAmount >= 8000000;

        return NextResponse.json({
          success: true,
          accumulated_cost: accumCost,
          calculated_depreciation_equivalent: depAmount,
          isCostWarning,
          isDepLimitWarning,
          notice: isCostWarning ? "경고: 법인 차량 누적 유지비가 1,200만 원을 초과했습니다. 국세청 표준 운행기록부를 반드시 출력 및 작성하십시오." : "정상 범위"
        });
      }

      case "APPROVE_RESIGNATION_AUTO_MIGRATION": {
        // 대표(master)만 실행 가능
        const isMaster = userData.role === 'master' || userData.rank === '대표';
        if (!isMaster) {
          return NextResponse.json({ error: "퇴직 처리 및 계약 이양은 대표(master)만 실행할 수 있습니다." }, { status: 403 });
        }

        const { resignationData } = payload || {};
        if (!resignationData) {
          return NextResponse.json({ error: "퇴직 처리 데이터가 누락되었습니다." }, { status: 400 });
        }
        const employeeId = resignationData.employee_id;
        const successorId = resignationData.successor_id;

        if (!employeeId || !successorId) {
          return NextResponse.json({ error: "퇴직자 및 후임자 계정이 지정되지 않아 이양이 불가능합니다." }, { status: 400 });
        }

        // employee_id, successor_id 가 같은 회사 소속인지 확인
        const [empSnap, succSnap] = await Promise.all([
          adminDb.collection("Users").doc(employeeId).get(),
          adminDb.collection("Users").doc(successorId).get()
        ]);

        if (!empSnap.exists || empSnap.data()?.company_code !== company_code) {
          return NextResponse.json({ error: "퇴직자 계정이 존재하지 않거나 동일 회사 소속이 아닙니다." }, { status: 400 });
        }
        if (!succSnap.exists || succSnap.data()?.company_code !== company_code) {
          return NextResponse.json({ error: "후임자 계정이 존재하지 않거나 동일 회사 소속이 아닙니다." }, { status: 400 });
        }

        const resignDocRef = companyRef.collection("Resignations").doc();
        await resignDocRef.set({
          employee_id: employeeId,
          approved_by: uid,
          approved_at: new Date().toISOString(),
          status: "APPROVED"
        });

        const contractsQuery = companyRef.collection("Contracts").where("owner_id", "==", employeeId);
        const contractSnap = await contractsQuery.get();
        const batch = adminDb.batch();
        contractSnap.docs.forEach((doc) => {
          batch.update(doc.ref, { owner_id: successorId, migrated_at: new Date().toISOString(), migrated_by: uid });
        });
        await batch.commit();

        const branchUid = docBranchUid({ actor: userData });
        const auditRef = companyRef.collection("AuditTrailLogs").doc();
        await auditRef.set({
          event_type: "RESIGNATION_CONTRACT_MIGRATION",
          operator_id: uid,
          timestamp: new Date().toISOString(),
          description: `사직 승인 완료 및 계약 권한 자동 이양 성공 (퇴사자: ${employeeId} ➡️ 후임자: ${successorId})`,
          raw_payload: payload,
          branch_uid: branchUid,
        });

        return NextResponse.json({ success: true, migratedCount: contractSnap.size });
      }

      case "AS_PARTS_DEDUCT":
      case "AS_PARTS_DEDUCT_PESSIMISTIC_LOCK": {
        const { partId, deductQty } = payload || {};
        if (!partId) {
          return NextResponse.json({ error: "자재 ID가 누락되었습니다." }, { status: 400 });
        }

        const numQty = typeof deductQty === 'number' ? deductQty : Number(deductQty);
        if (typeof deductQty === 'boolean' || deductQty === null || deductQty === undefined || isNaN(numQty) || !Number.isInteger(numQty) || numQty < 1) {
          return NextResponse.json({ error: "차감 수량은 1 이상의 정수여야 합니다." }, { status: 400 });
        }

        const [canProduce, canWarehouse] = await Promise.all([
          checkWritePermission(uid, company_code, 'canWriteProduction', adminDb),
          checkWritePermission(uid, company_code, 'canManageWarehouse', adminDb)
        ]);

        if (!canProduce && !canWarehouse) {
          return NextResponse.json({ error: "생산 또는 창고 쓰기 권한이 없습니다." }, { status: 403 });
        }

        const partRef = companyRef.collection("InventoryParts").doc(partId);

        await adminDb.runTransaction(async (transaction) => {
          const partSnap = await transaction.get(partRef);
          if (!partSnap.exists) throw new Error("Inventory part not found");
          const pData = partSnap.data()!;

          const currentStock = Number(pData.stock || 0);
          const safetyStock = Number(pData.safety_stock || 10);
          const nextStock = currentStock - numQty;

          if (nextStock < 0) {
            throw new Error(`자재 부족: 현재고 ${currentStock}개, 요청 수량 ${numQty}개`);
          }

          transaction.update(partRef, { stock: nextStock, updated_at: new Date().toISOString() });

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
    return apiError(error);
  }
}
