import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { getAdminApp, adminDb } from "@/lib/firebase-admin";
import { getAuth } from "firebase-admin/auth";
import { verifyUser } from "@/lib/api-auth";

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.uid) {
      return NextResponse.json(
        { error: authResult.error || "Unauthorized" },
        { status: authResult.status || 401 }
      );
    }
    const user_id = authResult.uid;

    const userDoc = await adminDb.collection("Users").doc(user_id).get();
    const userData = userDoc.data() || authResult.userData;

    if (userData?.company_code) {
      const companyDoc = await adminDb.collection("Companies").doc(userData.company_code).get();
      if (companyDoc.exists) {
        const companyData = companyDoc.data();
        const isMaster =
          userData.role === "master" ||
          companyData?.master_uid === user_id ||
          companyData?.owner_uid === user_id ||
          companyData?.owner_id === user_id;
        const isClosed =
          companyData?.status === "DELETED" || Boolean(companyData?.deleted_at);

        if (isMaster && !isClosed) {
          return NextResponse.json(
            { error: "먼저 회사 폐업 또는 대표 이양을 진행해주세요." },
            { status: 409 }
          );
        }
      }
    }

    // 1단계: Firestore 원자적 트랜잭션 (소프트 딜리트 + 감사 적재)
    await adminDb.runTransaction(async (transaction) => {
      const userRef = adminDb.collection("Users").doc(user_id);
      const userSnap = await transaction.get(userRef);

      if (userSnap.exists) {
        transaction.update(userRef, {
          status: "WITHDRAWN",
          is_withdrawn: true,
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
    } catch (authErr: unknown) {
      const msg = authErr instanceof Error ? authErr.message : String(authErr);
      console.warn(`[WITHDRAW_AUTH_WARN] Firebase Auth 계정 삭제 경고 (${user_id}):`, msg);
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
    return apiError(error);
  }
}
