import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from "@/lib/api-auth";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { getAdminDb } from "@/lib/firebase-admin";
import { apiError } from "@/lib/apiErrorResponse";
import { getRouteLocale } from "@/utils/locale";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { email: reqEmail, isMobile, lang } = body;

    let authResult = await verifyUser(req);
    let uid = authResult.uid;
    let userEmail = reqEmail || authResult.userData?.email;

    if (!uid) {
      const authHeader = req.headers.get("Authorization");
      if (authHeader?.startsWith("Bearer ")) {
        const token = authHeader.split("Bearer ")[1];
        const projectId =
          process.env.FIREBASE_PROJECT_ID ||
          process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
          "";
        const decoded = await verifyFirebaseIdToken(token, projectId).catch(() => null);
        if (decoded?.uid) {
          uid = decoded.uid;
          userEmail = userEmail || decoded.email;
        }
      }
    }

    if (!uid) {
      return NextResponse.json(
        { error: authResult.error || "Unauthorized" },
        { status: authResult.status || 401 }
      );
    }

    const adminDb = getAdminDb();

    // 1. 탈퇴 여부 확인
    let userDoc = await adminDb.collection("Users").doc(uid).get();
    let userData = userDoc.data();

    if (userData && (userData.is_withdrawn === true || userData.status === "WITHDRAWN")) {
      return NextResponse.json(
        {
          success: false,
          code: "USER_WITHDRAWN",
          message: "탈퇴 처리된 계정입니다. 고객센터로 문의해 주세요.",
        },
        { status: 200 }
      );
    }

    // 2. Admins 컬렉션 또는 마스터 관리자 이메일 확인
    const adminDoc = await adminDb.collection("Admins").doc(uid).get();
    if (adminDoc.exists || userEmail === "eorldjq2000@gmail.com") {
      return NextResponse.json(
        {
          success: false,
          code: "ADMIN_REDIRECT",
          message: "관리자 전용 웹앱을 통해 로그인해주세요.",
        },
        { status: 200 }
      );
    }

    const sessionId = Math.random().toString(36).substring(2) + Date.now().toString(36);

    await adminDb
      .collection("Users")
      .doc(uid)
      .set(
        {
          sessionId,
          ...(userEmail ? { email: userEmail } : {}),
        },
        { merge: true }
      );

    // 3. BULLETPROOF ACCOUNT RECOVERY LOGIC (동일 이메일 중복계정 병합)
    let isRecovered = false;
    if (userEmail) {
      const querySnapshot = await adminDb
        .collection("Users")
        .where("email", "==", userEmail)
        .get();

      let bestDoc: FirebaseFirestore.QueryDocumentSnapshot | null = null;
      let highestLevel = -1;

      for (const d of querySnapshot.docs) {
        const data = d.data();
        let level = data.permission_level || 0;
        if (data.role === "admin") level = 999;
        else if (data.role === "master" || data.role === "personal") level = Math.max(level, 99);

        if (level > highestLevel || (level === highestLevel && d.id !== uid)) {
          highestLevel = level;
          bestDoc = d;
        }
      }

      if (bestDoc && bestDoc.id !== uid) {
        const oldData = bestDoc.data();

        await adminDb
          .collection("Users")
          .doc(uid)
          .set({
            ...oldData,
            uid,
            sessionId,
            migrated_from_uid: bestDoc.id,
          });

        if (oldData.role === "master" || oldData.role === "personal" || oldData.role === "admin") {
          if (oldData.company_code) {
            await adminDb
              .collection("Companies")
              .doc(oldData.company_code)
              .update({ master_uid: uid })
              .catch((err) => console.error("Companies master_uid update error:", err));
          }
        }

        await bestDoc.ref.delete().catch((err) => console.error("BestDoc delete error:", err));

        isRecovered = true;
        userDoc = await adminDb.collection("Users").doc(uid).get();
        userData = userDoc.data();
      }
    }

    // 4. 병합 후 role이 admin인지 재확인
    if (userData?.role === "admin") {
      return NextResponse.json(
        {
          success: false,
          code: "ADMIN_REDIRECT",
          message: "관리자 전용 웹앱을 통해 로그인해주세요.",
        },
        { status: 200 }
      );
    }

    const routeLocale = getRouteLocale(lang || "ko");
    const targetPath = isMobile
      ? `/${routeLocale}/mobile/dashboard`
      : `/${routeLocale}/dashboard`;

    return NextResponse.json(
      {
        success: true,
        targetPath,
        role: userData?.role || "user",
        isRecovered,
        sessionId,
        mfa_enabled: userData?.mfa_enabled === true,
        message: isRecovered
          ? "기존 계정 권한이 성공적으로 복구되었습니다!"
          : "계정 확인 완료",
      },
      { status: 200 }
    );
  } catch (error: any) {
    return apiError(error);
  }
}
