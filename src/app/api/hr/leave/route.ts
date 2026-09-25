import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { hrService } from "@/services/hr.service";
import { verifyUser } from "@/lib/api-auth";
import { prepareLeaveRequest } from "@/services/leave/prepareLeaveRequest";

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
    const prepared = await prepareLeaveRequest({
      company_code,
      requesterUid: uid,
      payload: body,
      options: { userName },
    });

    if (body.dry_run) {
      return NextResponse.json({
        success: true,
        dry_run: true,
        bucket: prepared.summary.bucket,
        leave_hours: prepared.summary.leave_hours,
        remaining_after: prepared.summary.remaining_after,
        excluded_holidays: prepared.summary.excluded_holidays,
        holiday_check: prepared.summary.holiday_check,
      }, { status: 200 });
    }

    const result = await hrService.requestLeave(company_code, prepared.data);
    return NextResponse.json({ success: true, id: result.id }, { status: 200 });
  } catch (error: any) {
    const status = error?.status || error?.statusCode || 500;
    return apiError(error, '휴가 신청 처리 중 오류가 발생했습니다.', status);
  }
}
