import { NextRequest, NextResponse } from "next/server";
import { hrService } from "@/services/hr.service";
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

    if (!companyCode) {
       return NextResponse.json({ error: "회사 코드가 누락되었습니다." }, { status: 403 });
    }

    const body = await request.json();
    
    // BOLA 방어 및 시간 조작 방어: hrService에서 serverTimestamp()로 펀칭
    const result = await hrService.punchAttendance(companyCode, body);

    return NextResponse.json({ success: true, id: result.id }, { status: 200 });
  } catch (error) {
    console.error("Attendance API Error:", error);
    // Error Boundary Masking
    if (error instanceof Error && error.message === 'Unauthorized') {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "시스템 처리 중 오류가 발생했습니다. (Err-500)" }, { status: 500 });
  }
}
