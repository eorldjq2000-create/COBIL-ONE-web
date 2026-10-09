import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from "@/lib/api-auth";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { isPortalClaim } from "@/lib/portal/portalClaim";
import { getAdminDb } from "@/lib/firebase-admin";
import { apiError } from "@/lib/apiErrorResponse";
import { getRouteLocale } from "@/utils/locale";
import { recordRecoverAudit } from "./recoverAudit";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { isMobile, lang } = body;

    const authHeader = req.headers.get("Authorization");
    let verifiedToken: { uid: string; email?: string; email_verified?: boolean; [key: string]: any } | null = null;
    let unverifiedClaims: Record<string, any> | null = null;

    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.split("Bearer ")[1]?.trim();
      if (token) {
        const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "";
        try {
          verifiedToken = await verifyFirebaseIdToken(token, projectId);
        } catch {
          try {
            const parts = token.split('.');
            if (parts.length >= 2) unverifiedClaims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
          } catch { unverifiedClaims = null; }
        }
      }
    }

    const claimsForPortalCheck = verifiedToken || unverifiedClaims;
    if (claimsForPortalCheck && isPortalClaim(claimsForPortalCheck)) {
      return NextResponse.json(
        { error: "PORTAL_ACCOUNT", code: "PORTAL_ACCOUNT", message: "포털 계정은 내부 계정을 복구할 수 없습니다." },
        { status: 403 }
      );
    }

    const authResult = await verifyUser(req, { allowPending: true });
    let uid = authResult.uid;

    if (authResult.status !== 200 || !authResult.uid) {
      if (authResult.error === 'ACCOUNT_WITHDRAWN') {
        return NextResponse.json({ success: false, code: "USER_WITHDRAWN", message: "탈퇴 처리된 계정입니다. 고객센터로 문의해 주세요." }, { status: 200 });
      }
      if (authResult.error === 'ACCOUNT_BLOCKED') {
        return NextResponse.json({ success: false, code: "ACCOUNT_BLOCKED", message: "이용이 정지된 계정입니다. 관리자에게 문의해 주세요." }, { status: 200 });
      }
      if (authResult.status === 404 || authResult.error === 'User not found') {
        if (verifiedToken?.uid) uid = verifiedToken.uid;
        else return NextResponse.json({ error: authResult.error || "User not found" }, { status: 404 });
      } else {
        return NextResponse.json({ error: authResult.error || "Unauthorized", code: authResult.error }, { status: authResult.status || 401 });
      }
    }
    if (!uid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    if (verifiedToken && authResult.uid && verifiedToken.uid !== authResult.uid) {
      verifiedToken = null;
    }

    const tokenEmail = verifiedToken?.email;
    const isTokenEmailVerified = verifiedToken?.email_verified === true;
    const userEmail = tokenEmail || authResult.userData?.email;

    const adminDb = getAdminDb();

    // 1. 탈퇴 여부 확인
    let userDoc = await adminDb.collection("Users").doc(uid).get();
    let userData = userDoc.data();

    if (userData && (userData.is_withdrawn === true || userData.status === "WITHDRAWN")) {
      return NextResponse.json(
        { success: false, code: "USER_WITHDRAWN", message: "탈퇴 처리된 계정입니다. 고객센터로 문의해 주세요." },
        { status: 200 }
      );
    }

    // 2. Admins 컬렉션 또는 마스터 관리자 이메일 확인
    const adminDoc = await adminDb.collection("Admins").doc(uid).get();
    if (adminDoc.exists || userEmail === "eorldjq2000@gmail.com") {
      return NextResponse.json(
        { success: false, code: "ADMIN_REDIRECT", message: "관리자 전용 웹앱을 통해 로그인해주세요." },
        { status: 200 }
      );
    }

    const sessionId = Math.random().toString(36).substring(2) + Date.now().toString(36);

    await adminDb.collection("Users").doc(uid).set(
      { sessionId, ...(userEmail ? { email: userEmail } : {}) },
      { merge: true }
    );

    // 3. BULLETPROOF ACCOUNT RECOVERY LOGIC (동일 이메일 중복계정 병합)
    // 오직 Bearer 토큰 검증 완료(email_verified === true) 및 토큰 이메일 일치 시에만 병합 수행
    let isRecovered = false;
    if (tokenEmail && isTokenEmailVerified) {
      const searchEmails = Array.from(new Set([tokenEmail, tokenEmail.toLowerCase()]));
      const querySnapshot =
        searchEmails.length > 1
          ? await adminDb.collection("Users").where("email", "in", searchEmails).get()
          : await adminDb.collection("Users").where("email", "==", tokenEmail).get();

      let bestDoc: FirebaseFirestore.QueryDocumentSnapshot | null = null;
      let highestLevel = -1;

      for (const d of querySnapshot.docs) {
        if (d.id === uid) continue;
        const data = d.data();

        // 조건 a: 옮겨올 문서의 email이 토큰 이메일과 대소문자 무시 정확히 일치
        if (!data.email || typeof data.email !== "string" || data.email.toLowerCase() !== tokenEmail.toLowerCase()) continue;
        // 조건 b: 옮겨올 문서의 role이 admin이 아님 (관리자 권한은 복사 제외)
        if (data.role === "admin") continue;
        // 조건 c: 옮겨올 문서가 탈퇴 또는 정지 상태가 아님
        if (data.is_withdrawn === true || data.status === "WITHDRAWN" || data.is_blocked === true) continue;

        let level = data.permission_level || 0;
        if (data.role === "master" || data.role === "personal") level = Math.max(level, 99);
        if (level > highestLevel) {
          highestLevel = level;
          bestDoc = d;
        }
      }

      if (bestDoc && bestDoc.id !== uid) {
        const oldData = bestDoc.data();
        await adminDb.collection("Users").doc(uid).set({
          ...oldData,
          uid,
          sessionId,
          migrated_from_uid: bestDoc.id,
        });

        if ((oldData.role === "master" || oldData.role === "personal") && oldData.company_code) {
          await adminDb.collection("Companies").doc(oldData.company_code).update({ master_uid: uid })
            .catch((err) => console.error("Companies master_uid update error:", err));
        }

        await bestDoc.ref.delete().catch((err) => console.error("BestDoc delete error:", err));
        isRecovered = true;

        if (oldData.company_code) {
          try {
            await recordRecoverAudit({
              adminDb,
              company_code: oldData.company_code,
              newUid: uid,
              oldUid: bestDoc.id,
              oldData,
              email: userEmail,
            });
          } catch (auditErr) {
            console.error("[recover-account] audit failed:", auditErr);
          }
        }

        userDoc = await adminDb.collection("Users").doc(uid).get();
        userData = userDoc.data();
      }
    }

    // 4. 병합 후 role이 admin인지 재확인
    if (userData?.role === "admin") {
      return NextResponse.json(
        { success: false, code: "ADMIN_REDIRECT", message: "관리자 전용 웹앱을 통해 로그인해주세요." },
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
        message: isRecovered ? "기존 계정 권한이 성공적으로 복구되었습니다!" : "계정 확인 완료",
      },
      { status: 200 }
    );
  } catch (error: any) {
    return apiError(error);
  }
}
