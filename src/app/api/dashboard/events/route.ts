import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { isLeaderOrMaster } from '@/lib/noticePermission';

export async function DELETE(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const userCompanyCode = authResult.userData.company_code;

    if (!userCompanyCode) {
      return NextResponse.json({ error: "Forbidden: No company code found for user" }, { status: 403 });
    }

    // URL 파라미터 파싱
    const { searchParams } = new URL(request.url);
    const eventId = searchParams.get("eventId");

    if (!eventId) {
      return NextResponse.json({ error: "Bad Request: eventId is required" }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const eventRef = adminDb.collection("Companies").doc(userCompanyCode).collection("Events").doc(eventId);
    const eventDoc = await eventRef.get();
    if (!eventDoc.exists) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 });
    }

    const eventData = eventDoc.data();
    const hasUidField = Boolean(eventData?.uid || eventData?.created_by_uid || eventData?.assignee_uid);

    let isCreator = false;
    if (hasUidField) {
      isCreator = Boolean(
        (eventData?.uid && eventData.uid === authResult.uid) ||
        (eventData?.created_by_uid && eventData.created_by_uid === authResult.uid)
      );
    } else {
      isCreator = Boolean(
        eventData?.created_by && (eventData.created_by === authResult.userData.user_name || eventData.created_by === authResult.uid)
      );
    }

    const isPrivileged = isLeaderOrMaster(authResult.userData);

    if (!isCreator && !isPrivileged) {
      return NextResponse.json(
        { error: "Forbidden: 일정 작성자 또는 팀장급 이상만 일정을 삭제할 수 있습니다" },
        { status: 403 }
      );
    }

    // BOLA 방어 완료: 클라이언트 파라미터 무시하고 서버 companyCode 강제 사용
    await eventRef.delete();

    return NextResponse.json({ success: true, message: "Event deleted successfully" });
  } catch (error: any) {
    return apiError(error);
  }
}
