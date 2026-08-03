import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { cookies } from "next/headers";

export async function DELETE(request: Request) {
  try {
    const cookieStore = await cookies();
    let token = cookieStore.get("session_token")?.value;

    if (!token) {
      const authHeader = request.headers.get("Authorization");
      if (authHeader?.startsWith("Bearer ")) {
        token = authHeader.split("Bearer ")[1];
      }
    }

    if (!token) {
      return NextResponse.json({ error: "Unauthorized: Session token missing" }, { status: 401 });
    }

    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "";
    const decodedToken = await verifyFirebaseIdToken(token, projectId);

    if (!decodedToken) {
      return NextResponse.json({ error: "Unauthorized: Invalid token" }, { status: 401 });
    }

    // BOLA 방어: 서버에서 토큰에 박힌 company_code 추출
    const companyCode = decodedToken.company_code;
    if (!companyCode) {
      return NextResponse.json({ error: "Forbidden: No company code found in token" }, { status: 403 });
    }

    // URL 파라미터 파싱
    const { searchParams } = new URL(request.url);
    const eventId = searchParams.get("eventId");

    if (!eventId) {
      return NextResponse.json({ error: "Bad Request: eventId is required" }, { status: 400 });
    }

    const adminDb = getAdminDb();
    
    // BOLA 방어 완료: 클라이언트 파라미터 무시하고 서버 companyCode 강제 사용
    await adminDb.collection("Companies").doc(companyCode).collection("Events").doc(eventId).delete();

    return NextResponse.json({ success: true, message: "Event deleted successfully" });
  } catch (error: any) {
    console.error("Error in DELETE /api/dashboard/events:", error);
    return NextResponse.json(
      { error: "Internal Server Error", details: error.message },
      { status: 500 }
    );
  }
}
