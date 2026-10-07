import { NextResponse } from "next/server";
import type { ScmActionContext } from "./types";
import { docBranchUid, resolveActorBranchUid } from "@/lib/branch/docBranch";
import { logPinFailureAudit } from "./workorders.parts";

export async function handleCreateWorkorder(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  const { orderData, emergency_bypass, bypass_reason, worker_id, worker_pin, manager_id, manager_pin } = payload;
  const isMoldMaintenance = orderData?.is_mold_maintenance === true;

  const actorBranch = await resolveActorBranchUid(adminDb, company_code, uid);

  // 1. SOP plan 승인 여부 사전 확인 (긴급 우회 필요 여부 판단)
  const sopRef = companyRef.collection("SOP_Plans").doc(orderData?.sop_plan_id || "default");
  const sopSnap = await sopRef.get();
  const isSopApproved = isMoldMaintenance || (sopSnap.exists && sopSnap.data()?.status === "APPROVED");

  let forceApproved = false;

  if (!isSopApproved) {
    if (emergency_bypass === true && bypass_reason?.trim()) {
      if (!worker_id || !worker_pin || !manager_id || !manager_pin) {
        throw new Error("S&OP 긴급 우회 기동을 위해 기안자 및 2차 관리자(공장장/QA)의 이중 서명 PIN이 필요합니다.");
      }

      const { resolveAndVerifyPin } = await import("@/lib/production/pinVerification");

      const workerRes = await resolveAndVerifyPin(company_code, worker_id, worker_pin, adminDb);
      if (!workerRes.ok) {
        return await logPinFailureAudit({
          companyRef,
          uid,
          eventType: "EMERGENCY_WORKORDER_PIN_FAILED",
          description: `S&OP 긴급 우회 1차 작업자 PIN 검증 실패 (사번: ${worker_id}, 사유: ${workerRes.reason})`,
          role: "WORKER",
          reason: workerRes.reason,
          branchUid: docBranchUid({ actor: actorBranch }),
        });
      }

      const managerRes = await resolveAndVerifyPin(company_code, manager_id, manager_pin, adminDb);
      if (!managerRes.ok) {
        return await logPinFailureAudit({
          companyRef,
          uid,
          eventType: "EMERGENCY_WORKORDER_PIN_FAILED",
          description: `S&OP 긴급 우회 2차 공장장/QA PIN 검증 실패 (사번: ${manager_id}, 사유: ${managerRes.reason})`,
          role: "MANAGER",
          reason: managerRes.reason,
          branchUid: docBranchUid({ actor: actorBranch }),
        });
      }

      forceApproved = true;
    } else {
      return NextResponse.json({ error: "S&OP 판매 계획이 승인되지 않아 작업 지시 생성이 불가능합니다." }, { status: 400 });
    }
  }

  const workOrderRef = companyRef.collection("WorkOrders").doc();
  const workOrderBranch = docBranchUid({ source: orderData, actor: actorBranch });
  const auditBranch = docBranchUid({ actor: actorBranch });

  await adminDb.runTransaction(async (transaction: any) => {
    transaction.set(workOrderRef, {
      ...orderData,
      company_code: company_code,
      status: "PENDING",
      created_at: new Date().toISOString(),
      emergency_bypass_active: forceApproved,
      created_by_worker: worker_id || uid,
      branch_uid: workOrderBranch,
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
      },
      branch_uid: auditBranch,
    });
  });

  return NextResponse.json({ success: true, workOrderId: workOrderRef.id });
}

export async function handleBypassRoute(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  const { bypassData } = payload;
  const { resolveAndVerifyPin } = await import("@/lib/production/pinVerification");

  const actorBranch = await resolveActorBranchUid(adminDb, company_code, uid);
  const auditBranch = docBranchUid({ actor: actorBranch });

  const workerRes = await resolveAndVerifyPin(company_code, bypassData?.worker_id, bypassData?.worker_pin, adminDb);
  if (!workerRes.ok) {
    return await logPinFailureAudit({
      companyRef,
      uid,
      eventType: "BYPASS_ROUTE_PIN_FAILED",
      description: `공정 우회 1차 작업자 PIN 검증 실패 (사번: ${bypassData?.worker_id}, 사유: ${workerRes.reason})`,
      role: "WORKER",
      reason: workerRes.reason,
      branchUid: auditBranch,
    });
  }

  const managerRes = await resolveAndVerifyPin(company_code, bypassData?.manager_id, bypassData?.manager_pin, adminDb);
  if (!managerRes.ok) {
    return await logPinFailureAudit({
      companyRef,
      uid,
      eventType: "BYPASS_ROUTE_PIN_FAILED",
      description: `공정 우회 2차 공장장/QA PIN 검증 실패 (사번: ${bypassData?.manager_id}, 사유: ${managerRes.reason})`,
      role: "MANAGER",
      reason: managerRes.reason,
      branchUid: auditBranch,
    });
  }

  const routeRef = companyRef.collection("BypassRoutes").doc();

  await adminDb.runTransaction(async (transaction: any) => {
    const { worker_pin, manager_pin, ...safeBypassData } = bypassData || {};

    transaction.set(routeRef, {
      ...safeBypassData,
      company_code: company_code,
      approved_by: uid,
      worker_id: bypassData.worker_id,
      worker_uid: workerRes.uid,
      manager_id: bypassData.manager_id,
      manager_uid: managerRes.uid,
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
        ...safeBypassData,
        worker_pin: "[MASKED]",
        manager_pin: "[MASKED]"
      },
      branch_uid: auditBranch,
    });
  });

  return NextResponse.json({ success: true, routeId: routeRef.id });
}
