import { NextRequest, NextResponse } from "next/server";
import { approvalService } from "@/services/approval.service";
import { verifyUser } from "@/lib/api-auth";
import { isAllowedOrigin } from "@/lib/security/originGuard";
import { apiError } from "@/lib/apiErrorResponse";
import { leaveMovedResponse } from "@/lib/hr/leaveMoved";

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin") || request.headers.get("referer");
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
    
    // CSRF Protection
    if (!isAllowedOrigin(origin, siteUrl)) {
      return NextResponse.json({ error: "CSRF Token missing or invalid origin" }, { status: 403 });
    }

    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || "Unauthorized" }, { status: authResult.status || 401 });
    }
    const uid = authResult.uid;
    const company_code = authResult.userData.company_code;

    if (!company_code || !uid) {
       return NextResponse.json({ error: "권한 정보가 누락되었습니다." }, { status: 403 });
    }

    const body = await request.json();
    const {
      action = 'PROCESS', collectionName = 'Approvals', approvalId, payload,
      comment, isProxy, actualApproverStr, approvalAction, signatureDataUrl, updates,
      expected_step_index,
    } = body;

    // 휴가 결재는 PG 휴가 신청(/api/v2/hr/me/leave-requests)과 휴가 승인 전이로 옮겼다(PGR166). 옛 LeaveRequests 에는 새로 쓰지 않는다
    if (collectionName === 'LeaveRequests' || (action === 'CREATE' && payload?.doc_type === '휴가신청서')) {
      return leaveMovedResponse('/api/v2/hr/me/leave-requests');
    }

    if (action === 'WITHDRAW') {
      if (!approvalId) {
        return NextResponse.json({ error: "결재 문서 ID가 없습니다." }, { status: 400 });
      }
      const { withdrawApprovalRequest } = await import('@/services/approval/approvalWithdraw');
      const result = await withdrawApprovalRequest(
        company_code, collectionName, approvalId, uid, comment, actualApproverStr
      );
      return NextResponse.json(result, { status: 200 });
    }

    if (action === 'RESUBMIT') {
      if (!approvalId) {
        return NextResponse.json({ error: "결재 문서 ID가 없습니다." }, { status: 400 });
      }
      const { resubmitApprovalRequest } = await import('@/services/approval/approvalWithdraw');
      const result = await resubmitApprovalRequest(
        company_code, collectionName, approvalId, uid, updates, comment, actualApproverStr
      );
      return NextResponse.json(result, { status: 200 });
    }

    if (action === 'CREATE') {
      if (!payload) {
        return NextResponse.json({ error: "기안 데이터가 없습니다." }, { status: 400 });
      }
      const headerIdem = request.headers.get("Idempotency-Key") || request.headers.get("idempotency-key");
      if (headerIdem && !payload.idempotency_key) {
        payload.idempotency_key = headerIdem;
      }
      const result = await approvalService.createRequest(company_code, payload, uid);
      return NextResponse.json({ success: true, ...result }, { status: 200 });
    }

    const ALLOWED_APPROVAL_COLLECTIONS = ['Approvals', 'LeaveRequests', 'Workflow_Docs'] as const;
    type AllowedCollection = (typeof ALLOWED_APPROVAL_COLLECTIONS)[number];
    if (action !== 'CREATE') {
      if (!collectionName || !ALLOWED_APPROVAL_COLLECTIONS.includes(collectionName as AllowedCollection)) {
        return NextResponse.json({ error: "허용되지 않은 결재 대상 컬렉션입니다." }, { status: 400 });
      }
    }

    if (!approvalId) {
      return NextResponse.json({ error: "결재 문서 ID가 없습니다." }, { status: 400 });
    }

    const processAct = action === 'RESERVE' ? 'RESERVE' : (approvalAction === 'REJECTED' || body.actionType === 'REJECTED' ? 'REJECTED' : 'APPROVED');

    const result = await approvalService.processRequest(
      company_code,
      collectionName,
      approvalId,
      uid,
      processAct,
      comment,
      isProxy,
      actualApproverStr,
      signatureDataUrl,
      ...(expected_step_index !== undefined ? [expected_step_index] : [])
    );

    return NextResponse.json({ ...result, success: true }, { status: 200 });
  } catch (error: any) {
    console.error("Approval API Error:", error);
    const msg = String(error?.message || '');
    if (error.code === 'STEP_ALREADY_PROCESSED' || error.code === 'ALREADY_ACTED' || error.code === 'IDEMPOTENCY_CONFLICT') {
      return NextResponse.json(
        { error: msg || '이미 처리되었거나 충돌이 발생했습니다.', code: error.code },
        { status: 409 }
      );
    }
    if (error.code === 'PARALLEL_STEP_INVALID' || error.code === 'PARALLEL_NOT_SUPPORTED' ||
        error.code === 'SIGNATURE_TOO_LARGE' || error.code === 'DOCUMENT_TOO_LARGE') {
      return NextResponse.json(
        { error: msg || '잘못된 요청입니다.', code: error.code },
        { status: 400 }
      );
    }
    if (error.code === 'MODULE_NOT_SUBSCRIBED' || error.code === 'NOT_YOUR_TURN') {
      return NextResponse.json(
        { error: msg || '권한이 없습니다.', code: error.code },
        { status: 403 }
      );
    }
    if (error.code === 'BUDGET_BLOCKED') {
      return NextResponse.json(
        { error: msg, code: 'BUDGET_BLOCKED', budget_check: error.budget_check },
        { status: 409 }
      );
    }
    if (error.code === 'ALREADY_IN_REVIEW' || error.status === 409 || error.code === 409) {
      return NextResponse.json({ error: msg, code: error.code || 'CONFLICT' }, { status: 409 });
    }
    if (error.code === 'NOT_SUPPORTED') {
      return NextResponse.json({ error: msg, code: 'NOT_SUPPORTED' }, { status: 400 });
    }
    if (error.status === 403 || error.code === 403 || msg.includes('기안자 본인') || msg.includes('대표(master)만') || msg.includes('대표(master) 또는')) {
      return NextResponse.json({ error: msg }, { status: 403 });
    }
    const badReqKeywords = [
      '허용되지 않은 결재', '결재선', '결재 권한이 없습니다.',
      '이미 처리된 결재입니다.', '이미 처리 완료된 결재 문서입니다.',
      '결재 문서를 찾을 수 없습니다.', '자필 서명이 필수입니다'
    ];
    if (error.status === 400 || error.code === 400 || badReqKeywords.some(k => msg.includes(k))) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    if (msg === 'Unauthorized') {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const status = error.status || 500;
    return apiError(error, '결재 처리 중 서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.', status);
  }
}
