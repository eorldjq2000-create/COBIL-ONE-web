import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";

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
    
    // BOLA 방어 완료: 클라이언트 파라미터 무시하고 서버 companyCode 강제 사용
    await adminDb.collection("Companies").doc(userCompanyCode).collection("Events").doc(eventId).delete();

    return NextResponse.json({ success: true, message: "Event deleted successfully" });
  } catch (error: any) {
    console.error("Error in DELETE /api/dashboard/events:", error);
    return NextResponse.json(
      { error: "Internal Server Error", details: error.message },
      { status: 500 }
    );
  }
}
