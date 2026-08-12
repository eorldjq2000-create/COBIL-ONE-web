import { NextRequest, NextResponse } from "next/server";
import { authService } from "@/services/auth.service";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { getAdminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { RankWeight } from "@/contexts/AuthContext";
import { checkWritePermission } from "@/utils/permissions";

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin") || request.headers.get("referer");
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
    
    // CSRF Protection
    if (origin && !origin.startsWith(siteUrl) && !origin.includes("cobil.kr") && !origin.includes("localhost")) {
      return NextResponse.json({ error: "CSRF Token missing or invalid origin" }, { status: 403 });
    }

    let uid = "";
    let company_code = "";

    // 1) Session Cookie Auth
    const sessionCookie = request.cookies.get("session")?.value;
    if (sessionCookie) {
      try {
        const decodedClaims = await authService.verifySessionCookie(sessionCookie);
        uid = decodedClaims.uid;
        company_code = decodedClaims.company_code || decodedClaims.company_code;
      } catch (e) {
        // Fallback to Bearer token
      }
    }

    // 2) Fallback to Bearer Authorization Header
    if (!uid || !company_code) {
      const authHeader = request.headers.get("Authorization");
      if (authHeader?.startsWith("Bearer ")) {
        const token = authHeader.split("Bearer ")[1];
        const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "";
        try {
          const decodedToken = await verifyFirebaseIdToken(token, projectId);
          uid = decodedToken.uid;
        } catch (e) {
          console.error("Bearer token verify error:", e);
        }
      }
    }

    if (!uid) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const adminDb = getAdminDb();

    // Fetch caller user info from Firestore Users collection
    const userDoc = await adminDb.collection("Users").doc(uid).get();
    if (!userDoc.exists) {
      return NextResponse.json({ error: "User profile not found" }, { status: 401 });
    }

    const userData = userDoc.data()!;
    if (!company_code) {
      company_code = userData.company_code || userData.company_code;
    }

    if (!company_code) {
      return NextResponse.json({ error: "Company code missing" }, { status: 401 });
    }

    const callerRank = userData.rank || "사원";
    const callerRole = userData.role || "user";
    const callerBranch = userData.branch || "HQ";
    const callerName = userData.user_name || userData.name || "담당자";
    const callerRankWeight = RankWeight[callerRank] ?? 0;

    const body = await request.json();
    const { poId, action } = body;

    if (!poId || !action || (action !== "reserve" && action !== "approve")) {
      return NextResponse.json({ error: "잘못된 요청 파라미터입니다." }, { status: 400 });
    }

    // 결재 관련 액션의 최소 자격 검증 — 매트릭스 기반 게이트
    // (기존 결재선 세부 로직은 이 검증 이후 그대로 유지)
    const canApprove = callerRole === 'master'
      || await checkWritePermission(uid, company_code, 'canApproveOrders', adminDb);
    if (!canApprove) {
      return NextResponse.json({ error: "결재/승인 권한이 없습니다. (권한: canApproveOrders)" }, { status: 403 });
    }

    const poRef = adminDb.collection("Companies").doc(company_code).collection("PurchaseOrders").doc(poId);

    if (action === "reserve") {
      const poDoc = await poRef.get();
      if (!poDoc.exists) {
        return NextResponse.json({ error: "해당 발주서를 찾을 수 없습니다." }, { status: 404 });
      }

      const poData = poDoc.data()!;
      const newLine = [...(poData.approval_line || [])];
      let found = false;

      newLine.forEach((step: any) => {
        if (step.uid === uid && step.status === "PENDING") {
          step.is_auto_approved = true;
          found = true;
        }
      });

      if (!found) {
        return NextResponse.json({ error: "사전 예약을 걸 수 있는 권한이 없습니다." }, { status: 403 });
      }

      await poRef.update({ approval_line: newLine });
      return NextResponse.json({ success: true, message: "사전 결재 예약이 완료되었습니다." }, { status: 200 });
    }

    if (action === "approve") {
      const resultMessage = await adminDb.runTransaction(async (transaction) => {
        const poDoc = await transaction.get(poRef);
        if (!poDoc.exists) {
          throw new Error("PO_NOT_FOUND");
        }

        const poData = poDoc.data()!;
        if (poData.created_by === uid) {
          throw new Error("SELF_APPROVAL_FORBIDDEN");
        }

        const approvalLine = poData.approval_line || [];
        const currentStepIndex = poData.current_step_index || 0;
        const currentStep = approvalLine[currentStepIndex];

        const isCurrentApprover = currentStep?.uid === uid;
        const isBranchManager = (callerRank === "지점장" || callerRankWeight >= 50) && callerBranch === (poData.branch || "HQ");
        const isHQAdmin = callerRankWeight >= 50 || callerRole === "master";

        let canProxy = false;
        if (!isCurrentApprover && currentStep?.uid) {
          // 1) 24h delay check
          const pendingSince = poData.pending_since?.toDate ? poData.pending_since.toDate() : (poData.pending_since ? new Date(poData.pending_since) : null);
          const hoursPending = pendingSince ? (Date.now() - pendingSince.getTime()) / 3600000 : 0;
          if (hoursPending >= 24) {
            canProxy = true;
          } else {
            // 2) Check vacation status of current approver
            const targetUserDoc = await transaction.get(adminDb.collection("Users").doc(currentStep.uid));
            if (targetUserDoc.exists && targetUserDoc.data()?.work_type === "휴가/부재중") {
              canProxy = true;
            }
          }
        }

        if (!isCurrentApprover && !isBranchManager && !isHQAdmin && !canProxy) {
          throw new Error("NO_APPROVAL_PERMISSION");
        }

        const newLine = [...approvalLine];
        let newIndex = currentStepIndex;

        if (isBranchManager || isHQAdmin) {
          // 직권 최종 승인
          for (let i = newIndex; i < newLine.length; i++) {
            newLine[i].status = "SKIPPED";
            newLine[i].actual_approver_uid = uid;
            newLine[i].actual_approver_name = callerName + " (직권 승인)";
            newLine[i].approved_at = new Date().toISOString();
          }
          newIndex = newLine.length;
        } else {
          // 일반/대리 승인
          newLine[newIndex].status = "APPROVED";
          newLine[newIndex].actual_approver_uid = uid;
          newLine[newIndex].actual_approver_name = isCurrentApprover ? callerName : `${callerName} (대리 결재)`;
          newLine[newIndex].approved_at = new Date().toISOString();
          newIndex++;

          // Domino auto-approve logic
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
          status: isFinished ? "PENDING_INBOUND" : "PENDING_APPROVAL",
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
    if (error.message === "PO_NOT_FOUND") {
      return NextResponse.json({ error: "해당 발주서를 찾을 수 없습니다." }, { status: 404 });
    }
    if (error.message === "SELF_APPROVAL_FORBIDDEN") {
      return NextResponse.json({ error: "보안 위반: 본인이 상신한 기안은 직권 승인(대결)이 불가합니다." }, { status: 403 });
    }
    if (error.message === "NO_APPROVAL_PERMISSION") {
      return NextResponse.json({ error: "현재 대리 결재(Skip) 권한이 없습니다. (상급자 부재 또는 24시간 지연 시 활성화)" }, { status: 403 });
    }
    return NextResponse.json({ error: "시스템 처리 중 오류가 발생했습니다. (Err-500)" }, { status: 500 });
  }
}
