import { NextRequest, NextResponse } from "next/server";
import { verifyUser, resolveUidFromRequest } from "@/lib/api-auth";
import { verifyTotpToken } from "@/lib/totp";
import { adminApp, getAdminDb } from "@/lib/firebase-admin";
import { getAuth } from "firebase-admin/auth";
import { apiError } from "@/lib/apiErrorResponse";
import { checkRateLimit } from "@/lib/rateLimit";
import { decryptMfaSecret } from "@/lib/mfaSecretCrypto";

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (!authResult.uid || !authResult.userData?.company_code) {
      return NextResponse.json(
        { error: authResult.error || "Unauthorized" },
        { status: 401 }
      );
    }

    const authResolution = await resolveUidFromRequest(req);
    const authTime = authResolution.decoded?.auth_time;
    if (typeof authTime !== "number") {
      return NextResponse.json(
        { success: false, message: "인증 토큰에 auth_time이 없습니다." },
        { status: 400 }
      );
    }

    const rateLimit = await checkRateLimit(`mfa_login_${authResult.uid}`, 5, 900);
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: "너무 많은 인증 시도가 있었습니다. 15분 후 다시 시도해주세요." },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { code } = body;

    if (!code || typeof code !== "string" || code.trim().length !== 6) {
      return NextResponse.json(
        { success: false, message: "6자리 인증 코드를 올바르게 입력해주세요." },
        { status: 400 }
      );
    }

    const adminDb = getAdminDb();
    const userDoc = await adminDb.collection("Users").doc(authResult.uid).get();
    const userData = userDoc.data();

    if (!userData || !userData.mfa_secret) {
      return NextResponse.json(
        { success: false, message: "등록된 2차인증 보안키가 없습니다." },
        { status: 400 }
      );
    }

    const decryptedSecret = decryptMfaSecret(userData.mfa_secret);

    const isValid = verifyTotpToken(decryptedSecret, code.trim());
    if (!isValid) {
      return NextResponse.json(
        { success: false, message: "인증 코드가 올바르지 않습니다. 다시 확인해주세요." },
        { status: 400 }
      );
    }

    const adminAuth = getAuth(adminApp);
    const userRecord = await adminAuth.getUser(authResult.uid);
    const currentClaims = userRecord.customClaims || {};

    await adminAuth.setCustomUserClaims(authResult.uid, {
      ...currentClaims,
      mfa_auth_time: authTime,
    });

    return NextResponse.json(
      {
        success: true,
        verified: true,
        refreshToken: true,
        message: "2차인증이 완료되었습니다.",
      },
      { status: 200 }
    );
  } catch (error: any) {
    return apiError(error);
  }
}
