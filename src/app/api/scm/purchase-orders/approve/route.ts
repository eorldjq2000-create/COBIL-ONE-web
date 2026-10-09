import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { RankWeight, RankType } from "@/contexts/AuthContext";
import { checkWritePermission } from "@/utils/permissions";
import { isAllowedOrigin } from "@/lib/security/originGuard";
import { isHqBranch, sameBranch } from "@/lib/branch/isHqBranch";
import { apiError } from "@/lib/apiErrorResponse";

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin") || request.headers.get("referer");
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
    if (!isAllowedOrigin(origin, siteUrl)) return NextResponse.json({ error: "CSRF Token missing or invalid origin" }, { status: 403 });

    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) return NextResponse.json({ error: authResult.error || "Unauthorized" }, { status: authResult.status || 401 });

    const uid = authResult.uid;
    const userData = authResult.userData;
    const company_code = userData.company_code;
    if (!company_code || !uid) return NextResponse.json({ error: "Company code missing" }, { status: 401 });
    if (userData.is_approved !== true) return NextResponse.json({ error: "미승인 계정은 발주 결재를 수행할 수 없습니다." }, { status: 403 });

    const adminDb = getAdminDb();
    const callerRank = (userData.rank as RankType) || "사원";
    const callerRole = userData.role || "user";
    const callerBranch = userData.branch || "";
    const callerName = userData.user_name || userData.name || "담당자";
    const callerRankWeight = (callerRank in RankWeight ? RankWeight[callerRank] : 0);

    const body = await request.json();
    const { poId, action } = body;
    if (!poId || !action || (action !== "reserve" && action !== "approve")) return NextResponse.json({ error: "잘못된 요청 파라미터입니다." }, { status: 400 });

    const canApprove = callerRole === 'master' || await checkWritePermission(uid, company_code, 'canApproveOrders', adminDb);
    if (!canApprove) return NextResponse.json({ error: "결재/승인 권한이 없습니다. (권한: canApproveOrders)" }, { status: 403 });

    const poRef = adminDb.collection("Companies").doc(company_code).collection("PurchaseOrders").doc(poId);

    if (action === "reserve") {
      const poDoc = await poRef.get();
      if (!poDoc.exists) return NextResponse.json({ error: "해당 발주서를 찾을 수 없습니다." }, { status: 404 });

      const poData = poDoc.data()!;
      const currentStatus = poData.status || "PENDING_APPROVAL";
      if (currentStatus !== "PENDING_APPROVAL" && currentStatus !== "PENDING") {
        return NextResponse.json({ error: "이미 결재 완료되었거나 취소된 발주서입니다. (결재 대기 상태만 사전 예약 가능)" }, { status: 409 });
      }

      const newLine = [...(poData.approval_line || [])];
      let found = false;
      newLine.forEach((step: any) => {
        if (step.uid === uid && step.status === "PENDING") { step.is_auto_approved = true; found = true; }
      });
      if (!found) return NextResponse.json({ error: "사전 예약을 걸 수 있는 권한이 없습니다." }, { status: 403 });

      await poRef.update({ approval_line: newLine });
      return NextResponse.json({ success: true, message: "사전 결재 예약이 완료되었습니다." }, { status: 200 });
    }

    if (action === "approve") {
      const resultMessage = await adminDb.runTransaction(async (transaction) => {
        const poDoc = await transaction.get(poRef);
        if (!poDoc.exists) throw new Error("PO_NOT_FOUND");

        const poData = poDoc.data()!;
        const currentStatus = poData.status || "PENDING_APPROVAL";
        if (currentStatus !== "PENDING_APPROVAL" && currentStatus !== "PENDING") {
          throw Object.assign(new Error("ALREADY_PROCESSED_STATUS"), { status: 409 });
        }
        if (poData.created_by === uid) throw new Error("SELF_APPROVAL_FORBIDDEN");

        const approvalLine = poData.approval_line || [];
        const currentStepIndex = poData.current_step_index || 0;
        const currentStep = approvalLine[currentStepIndex];

        const poBranch = poData.branch_id || poData.branch || "";
        const isPoHQ = isHqBranch(poBranch) || !poBranch;
        const isCallerHQ = isHqBranch(callerBranch);
        const isSameBranch = sameBranch(callerBranch, poBranch) || (isPoHQ && isCallerHQ);

        // 직권(본사) 승인 조건: 대표 또는 본사 소속 + 직급 이사 이상
        const isMasterOrCEO = callerRole === "master" || callerRank === "대표" || callerRankWeight >= 100;
        const isHQDirectorOrAbove = isCallerHQ && (callerRank === "이사" || callerRank === "대표" || callerRankWeight >= 90);
        const isHQAdmin = isMasterOrCEO || isHQDirectorOrAbove;

        if (poData.sqm_flag === true && poData.sqm_policy === 'APPROVAL' && !isHQAdmin) {
          throw new Error("SQM_HQ_APPROVAL_REQUIRED");
        }

        if (!isPoHQ && !isSameBranch && !isHQAdmin) throw new Error("BRANCH_MISMATCH");

        const isCurrentApprover = currentStep?.uid === uid && (isSameBranch || isHQAdmin);
        const isBranchManager = (callerRank === "지점장" || (isSameBranch && callerRankWeight >= 80)) && isSameBranch;
        const isSubsequentApprover = approvalLine.slice(currentStepIndex + 1).some((step: any) => step.uid === uid);

        let canProxy = false;
        if (!isCurrentApprover && isSubsequentApprover && currentStep?.uid && isSameBranch) {
          const pendingSince = poData.pending_since?.toDate ? poData.pending_since.toDate() : (poData.pending_since ? new Date(poData.pending_since) : null);
          const hoursPending = pendingSince ? (Date.now() - pendingSince.getTime()) / 3600000 : 0;
          if (hoursPending >= 24) {
            canProxy = true;
          } else {
            const targetUserDoc = await transaction.get(adminDb.collection("Users").doc(currentStep.uid));
            if (targetUserDoc.exists && targetUserDoc.data()?.work_type === "휴가/부재중") canProxy = true;
          }
        }

        if (!isCurrentApprover && !isBranchManager && !isHQAdmin && !canProxy) throw new Error("NO_APPROVAL_PERMISSION");

        const newLine = [...approvalLine];
        let newIndex = currentStepIndex;

        if (isBranchManager || isHQAdmin) {
          for (let i = newIndex; i < newLine.length; i++) {
            newLine[i].status = "SKIPPED";
            newLine[i].actual_approver_uid = uid;
            newLine[i].actual_approver_name = callerName + " (직권 승인)";
            newLine[i].approved_at = new Date().toISOString();
          }
          newIndex = newLine.length;
        } else if (newLine[newIndex]) {
          newLine[newIndex].status = "APPROVED";
          newLine[newIndex].actual_approver_uid = uid;
          newLine[newIndex].actual_approver_name = isCurrentApprover ? callerName : `${callerName} (대리 결재)`;
          newLine[newIndex].approved_at = new Date().toISOString();
          newIndex++;

          while (newIndex < newLine.length && newLine[newIndex].is_auto_approved) {
            newLine[newIndex].status = "APPROVED";
            newLine[newIndex].actual_approver_uid = newLine[newIndex].uid;
            newLine[newIndex].actual_approver_name = newLine[newIndex].name + " (사전 예약 자동 승인)";
            newLine[newIndex].approved_at = new Date().toISOString();
            newIndex++;
          }
        }

        const isFinished = newIndex >= newLine.length;
        transaction.update(poRef, {
          approval_line: newLine,
          current_step_index: newIndex,
          status: isFinished ? "APPROVED" : "PENDING_APPROVAL",
          pending_since: FieldValue.serverTimestamp(),
          approved_at: isFinished ? FieldValue.serverTimestamp() : null,
          approved_by: isFinished ? uid : null
        });

        return isFinished ? "최종 결재가 완료되었습니다!" : "결재가 다음 단계로 넘어갔습니다.";
      });

      return NextResponse.json({ success: true, message: resultMessage }, { status: 200 });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error: any) {
    console.error("Purchase Order Approve API Error:", error);
    const msg = error?.message;
    if (msg === "PO_NOT_FOUND") return NextResponse.json({ error: "해당 발주서를 찾을 수 없습니다." }, { status: 404 });
    if (msg === "ALREADY_PROCESSED_STATUS" || error?.status === 409 || error?.statusCode === 409) {
      return NextResponse.json({ error: "이미 결재 완료되었거나 취소된 발주서입니다. (결재 대기 상태만 승인 가능)" }, { status: 409 });
    }
    if (msg === "SELF_APPROVAL_FORBIDDEN") return NextResponse.json({ error: "보안 위반: 본인이 상신한 기안은 직권 승인(대결)이 불가합니다." }, { status: 403 });
    if (msg === "SQM_HQ_APPROVAL_REQUIRED") {
      return NextResponse.json({ error: '품질 경고 공급사 발주는 본사(이사 이상) 승인이 필요합니다.' }, { status: 403 });
    }
    if (msg === "BRANCH_MISMATCH" || msg === "NO_APPROVAL_PERMISSION") {
      return NextResponse.json({ error: "현재 결재 권한이 없습니다. (지점 불일치 또는 상급자 결재 필요)" }, { status: 403 });
    }
    return apiError(error, "발주 결재 처리 중 서버 오류가 발생했습니다.", 500);
  }
}
