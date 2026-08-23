import { NextRequest, NextResponse } from "next/server";
import { approvalService } from "@/services/approval.service";
import { verifyUser } from "@/lib/api-auth";

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin") || request.headers.get("referer");
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
    
    // CSRF Protection
    if (origin && !origin.startsWith(siteUrl) && !origin.includes("cobil.kr") && !origin.includes("localhost")) {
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
    const { action = 'PROCESS', collectionName = 'Approvals', approvalId, payload, comment, isProxy, actualApproverStr, approvalAction, signatureDataUrl } = body;

    if (action === 'CREATE') {
      if (!payload) {
        return NextResponse.json({ error: "기안 데이터가 없습니다." }, { status: 400 });
      }
      const result = await approvalService.createRequest(company_code, payload, uid);
      return NextResponse.json({ success: true, ...result }, { status: 200 });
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
      signatureDataUrl
    );

    return NextResponse.json({ ...result, success: true }, { status: 200 });
  } catch (error: any) {
    console.error("Approval API Error:", error);
    if (error.message === '결재 권한이 없습니다.' || error.message === '이미 처리된 결재입니다.' || error.message === '이미 처리 완료된 결재 문서입니다.' || error.message === '결재 문서를 찾을 수 없습니다.' || error.message === '이 결재 문서는 회사 정책상 자필 서명이 필수입니다. 서명 후 다시 시도해주세요.') {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error.message === 'Unauthorized') {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: error.message || "시스템 처리 중 오류가 발생했습니다. (Err-500)" }, { status: 500 });
  }
}
