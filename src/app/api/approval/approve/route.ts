import { NextRequest, NextResponse } from "next/server";
import { approvalService } from "@/services/approval.service";
import { authService } from "@/services/auth.service";

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin") || request.headers.get("referer");
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
    
    // CSRF Protection
    if (origin && !origin.startsWith(siteUrl) && !origin.includes("cobil.kr") && !origin.includes("localhost")) {
      return NextResponse.json({ error: "CSRF Token missing or invalid origin" }, { status: 403 });
    }

    const sessionCookie = request.cookies.get("session")?.value;
    if (!sessionCookie) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const decodedClaims = await authService.verifySessionCookie(sessionCookie);
    const companyCode = decodedClaims.companyCode;
    const uid = decodedClaims.uid;

    if (!companyCode || !uid) {
       return NextResponse.json({ error: "권한 정보가 누락되었습니다." }, { status: 403 });
    }

    const body = await request.json();
    const { approvalId, comment } = body;

    if (!approvalId) {
      return NextResponse.json({ error: "결재 문서 ID가 없습니다." }, { status: 400 });
    }

    await approvalService.approveRequest(companyCode, approvalId, uid, comment);

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: any) {
    console.error("Approval API Error:", error);
    if (error.message === '결재 권한이 없습니다.' || error.message === '이미 처리된 결재입니다.' || error.message === '결재 문서를 찾을 수 없습니다.') {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error.message === 'Unauthorized') {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "시스템 처리 중 오류가 발생했습니다. (Err-500)" }, { status: 500 });
  }
}
