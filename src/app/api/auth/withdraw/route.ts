import { NextRequest, NextResponse } from "next/server";
import { getAdminApp, adminDb } from "@/lib/firebase-admin";
import { getAuth } from "firebase-admin/auth";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    // eslint-disable-next-line no-restricted-syntax -- 프론트엔드/호환용 필드 파싱
    const user_id = body?.userId || body?.uid || body?.user_id;

    if (!user_id || typeof user_id !== "string") {
      return NextResponse.json(
        { error: "BAD_REQUEST", message: "userId 필드가 유효하지 않습니다." },
        { status: 400 }
      );
    }

    // 1단계: Firestore 원자적 트랜잭션 (소프트 딜리트 + 감사 적재)
    await adminDb.runTransaction(async (transaction) => {
      const userRef = adminDb.collection("Users").doc(user_id);
      const userDoc = await transaction.get(userRef);

      if (userDoc.exists) {
        transaction.update(userRef, {
          status: "WITHDRAWN",
          withdrawn_at: new Date(),
          isActive: false,
          updated_at: new Date(),
        });
      }

      // 감사 로그 기록
      const auditRef = adminDb.collection("AuditLog").doc();
      transaction.set(auditRef, {
        action: "USER_WITHDRAWN",
        user_id,
        timestamp: new Date(),
        ip_address: req.headers.get("x-forwarded-for") || "unknown",
      });
    });

    // 2단계: Firebase Auth 계정 삭제
    try {
      const adminApp = getAdminApp();
      await getAuth(adminApp).deleteUser(user_id);
    } catch (authErr: any) {
      console.warn(`[WITHDRAW_AUTH_WARN] Firebase Auth 계정 삭제 경고 (${user_id}):`, authErr?.message);
    }

    // 3단계: 쿠키 삭제 응답
    const response = NextResponse.json(
      { success: true, message: "회원 탈퇴 처리가 완료되었습니다." },
      { status: 200 }
    );

    response.cookies.set({
      name: "cobil_auth_token",
      value: "",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      path: "/",
      sameSite: "lax",
      maxAge: 0,
    });

    response.cookies.set({
      name: "session",
      value: "",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      path: "/",
      sameSite: "lax",
      maxAge: 0,
    });

    return response;
  } catch (error: any) {
    console.error("[POST /api/auth/withdraw] 회원탈퇴 오류:", error);
    return NextResponse.json(
      { error: "INTERNAL_SERVER_ERROR", message: error?.message || "회원 탈퇴 처리 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
