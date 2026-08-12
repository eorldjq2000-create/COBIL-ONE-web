import { NextRequest, NextResponse } from "next/server";
import { hrService } from "@/services/hr.service";
import { verifyUser } from "@/lib/api-auth";

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || "Unauthorized" }, { status: authResult.status || 401 });
    }

    const uid = authResult.uid;
    const company_code = authResult.userData.company_code;
    const userName = authResult.userData.user_name || authResult.userData.name || "";

    if (!uid || !company_code) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const result = await hrService.requestLeave(company_code, {
      ...body,
      uid,
      employee_name: body.employee_name || userName || "직원",
    });

    return NextResponse.json({ success: true, id: result.id }, { status: 200 });
  } catch (error: any) {
    console.error("Leave API Error:", error);
    return NextResponse.json({ error: "휴가 신청 처리 중 오류가 발생했습니다." }, { status: 500 });
  }
}
