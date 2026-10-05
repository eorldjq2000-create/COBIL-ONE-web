import { NextRequest, NextResponse } from "next/server";
import { hrService } from "@/services/hr.service";
import { verifyUser } from "@/lib/api-auth";
import { isAllowedOrigin } from "@/lib/security/originGuard";
import { apiError } from "@/lib/apiErrorResponse";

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
    const employeeName = authResult.userData.user_name || authResult.userData.name || "";

    if (!uid || !company_code) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Object.keys(body).length === 0) {
      return NextResponse.json({ error: "필수 입력값이 누락되었습니다." }, { status: 400 });
    }

    const result = await hrService.punchAttendance(company_code, {
      ...body,
      uid,
      employee_name: body.employee_name || employeeName || "직원"
    });

    return NextResponse.json({ success: true, id: result.id }, { status: 200 });
  } catch (error) {
    console.error("Attendance API Error:", error);
    if (error instanceof Error && error.message === 'Unauthorized') {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return apiError(error, '시스템 처리 중 오류가 발생했습니다. (Err-500)', 500);
  }
}
