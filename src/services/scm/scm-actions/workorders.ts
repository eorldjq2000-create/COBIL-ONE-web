import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { processConfirmShipment } from "@/lib/db/processConfirmShipment";
import type { ScmActionContext } from "./types";

export async function handleCreateWorkorder(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  {
        const { orderData, emergency_bypass, bypass_reason, worker_id, worker_pin, manager_id, manager_pin } = payload;
        const isMoldMaintenance = orderData?.is_mold_maintenance === true;
  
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
              const auditRef = companyRef.collection("AuditTrailLogs").doc();
              await auditRef.set({
                event_type: "EMERGENCY_WORKORDER_PIN_FAILED",
                operator_id: uid,
                timestamp: new Date().toISOString(),
                description: `S&OP 긴급 우회 1차 작업자 PIN 검증 실패 (사번: ${worker_id}, 사유: ${workerRes.reason})`,
                target_role: "WORKER",
                failure_reason: workerRes.reason
              });
  
              let msg = "1차 담당 작업자 PIN 서명 검증 실패";
              if (workerRes.reason === "NOT_FOUND") msg = "1차 작업자 사번을 찾을 수 없습니다.";
              if (workerRes.reason === "NO_PIN_SET") msg = "이 작업자는 아직 PIN을 설정하지 않았습니다 — 본인 계정으로 로그인 후 설정에서 PIN을 먼저 등록해주세요.";
              if (workerRes.reason === "INVALID_PIN") msg = "1차 작업자 PIN이 일치하지 않습니다.";
              if (workerRes.reason === "NOT_APPROVED") msg = "1차 작업자 계정은 아직 관리자 승인 대기 중입니다.";
  
              return NextResponse.json({ error: msg, reason: workerRes.reason }, { status: 400 });
            }
  
            const managerRes = await resolveAndVerifyPin(company_code, manager_id, manager_pin, adminDb);
            if (!managerRes.ok) {
              const auditRef = companyRef.collection("AuditTrailLogs").doc();
              await auditRef.set({
                event_type: "EMERGENCY_WORKORDER_PIN_FAILED",
                operator_id: uid,
                timestamp: new Date().toISOString(),
                description: `S&OP 긴급 우회 2차 공장장/QA PIN 검증 실패 (사번: ${manager_id}, 사유: ${managerRes.reason})`,
                target_role: "MANAGER",
                failure_reason: managerRes.reason
              });
  
              let msg = "2차 공장장/QA 책임자 PIN 승인 검증 실패";
              if (managerRes.reason === "NOT_FOUND") msg = "2차 공장장/QA 사번을 찾을 수 없습니다.";
              if (managerRes.reason === "NO_PIN_SET") msg = "이 공장장/QA 직원은 아직 PIN을 설정하지 않았습니다 — 본인 계정으로 로그인 후 설정에서 PIN을 먼저 등록해주세요.";
              if (managerRes.reason === "INVALID_PIN") msg = "2차 공장장/QA PIN이 일치하지 않습니다.";
              if (managerRes.reason === "NOT_APPROVED") msg = "2차 공장장/QA 계정은 아직 관리자 승인 대기 중입니다.";
  
              return NextResponse.json({ error: msg, reason: managerRes.reason }, { status: 400 });
            }
  
            forceApproved = true;
          } else {
            return NextResponse.json({ error: "S&OP 판매 계획이 승인되지 않아 작업 지시 생성이 불가능합니다." }, { status: 400 });
          }
        }
  
        const workOrderRef = companyRef.collection("WorkOrders").doc();
  
        await adminDb.runTransaction(async (transaction: any) => {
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
}

export async function handleBypassRoute(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code } = context;
  {
        const { bypassData } = payload;
        const { resolveAndVerifyPin } = await import("@/lib/production/pinVerification");
  
        const workerRes = await resolveAndVerifyPin(company_code, bypassData?.worker_id, bypassData?.worker_pin, adminDb);
        if (!workerRes.ok) {
          // 감사 로그에 실패 기록 (PIN 마스킹)
          const auditRef = companyRef.collection("AuditTrailLogs").doc();
          await auditRef.set({
            event_type: "BYPASS_ROUTE_PIN_FAILED",
            operator_id: uid,
            timestamp: new Date().toISOString(),
            description: `공정 우회 1차 작업자 PIN 검증 실패 (사번: ${bypassData?.worker_id}, 사유: ${workerRes.reason})`,
            target_role: "WORKER",
            failure_reason: workerRes.reason
          });
  
          let msg = "1차 담당 작업자 PIN 서명 검증 실패";
          if (workerRes.reason === "NOT_FOUND") msg = "1차 작업자 사번을 찾을 수 없습니다.";
          if (workerRes.reason === "NO_PIN_SET") msg = "이 작업자는 아직 PIN을 설정하지 않았습니다 — 본인 계정으로 로그인 후 설정에서 PIN을 먼저 등록해주세요.";
          if (workerRes.reason === "INVALID_PIN") msg = "1차 작업자 PIN이 일치하지 않습니다.";
          if (workerRes.reason === "NOT_APPROVED") msg = "1차 작업자 계정은 아직 관리자 승인 대기 중입니다.";
  
          return NextResponse.json({ error: msg, reason: workerRes.reason }, { status: 400 });
        }
  
        const managerRes = await resolveAndVerifyPin(company_code, bypassData?.manager_id, bypassData?.manager_pin, adminDb);
        if (!managerRes.ok) {
          // 감사 로그에 실패 기록 (PIN 마스킹)
          const auditRef = companyRef.collection("AuditTrailLogs").doc();
          await auditRef.set({
            event_type: "BYPASS_ROUTE_PIN_FAILED",
            operator_id: uid,
            timestamp: new Date().toISOString(),
            description: `공정 우회 2차 공장장/QA PIN 검증 실패 (사번: ${bypassData?.manager_id}, 사유: ${managerRes.reason})`,
            target_role: "MANAGER",
            failure_reason: managerRes.reason
          });
  
          let msg = "2차 공장장/QA 책임자 PIN 승인 검증 실패";
          if (managerRes.reason === "NOT_FOUND") msg = "2차 공장장/QA 사번을 찾을 수 없습니다.";
          if (managerRes.reason === "NO_PIN_SET") msg = "이 공장장/QA 직원은 아직 PIN을 설정하지 않았습니다 — 본인 계정으로 로그인 후 설정에서 PIN을 먼저 등록해주세요.";
          if (managerRes.reason === "INVALID_PIN") msg = "2차 공장장/QA PIN이 일치하지 않습니다.";
          if (managerRes.reason === "NOT_APPROVED") msg = "2차 공장장/QA 계정은 아직 관리자 승인 대기 중입니다.";
  
          return NextResponse.json({ error: msg, reason: managerRes.reason }, { status: 400 });
        }
  
        const routeRef = companyRef.collection("BypassRoutes").doc();
  
        await adminDb.runTransaction(async (transaction: any) => {
          // PIN 원문 제거 후 저장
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
            }
          });
        });
  
        return NextResponse.json({ success: true, routeId: routeRef.id });
      }
}
