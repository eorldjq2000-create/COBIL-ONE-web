import { NextRequest, NextResponse } from "next/server";
import { verifyUser, resolveUidFromRequest } from "@/lib/api-auth";
import { verifyTotpToken } from "@/lib/totp";
import { adminApp, getAdminDb } from "@/lib/firebase-admin";
import { getAuth } from "firebase-admin/auth";
import { apiError } from "@/lib/apiErrorResponse";
import { checkRateLimit } from "@/lib/rateLimit";
import { encryptMfaSecret } from "@/lib/mfaSecretCrypto";
import { generateBackupCodes, hashBackupCode } from "@/lib/mfaBackupCodes";
import { verifyCurrentMfaCode } from "@/lib/mfaCurrentCode";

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

    const rateLimit = await checkRateLimit(`mfa_enroll_${authResult.uid}`, 5, 900);
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: "너무 많은 인증 시도가 있었습니다. 15분 후 다시 시도해주세요." },
        { status: 429 }
      );
    }

    const adminDb = getAdminDb();
    const userDoc = await adminDb.collection("Users").doc(authResult.uid).get();
    const userData = userDoc.data();
    const isAlreadyEnrolled = userData?.mfa_enabled === true;

    const body = await req.json().catch(() => ({}));
    const { secret, code, current_code } = body;

    if (isAlreadyEnrolled) {
      if (!current_code || typeof current_code !== "string" || current_code.trim().length === 0) {
        return NextResponse.json(
          { success: false, message: "기존 2차인증 코드를 입력해주세요." },
          { status: 400 }
        );
      }
      const isCurrentValid = await verifyCurrentMfaCode(adminDb, authResult.uid, current_code.trim());
      if (!isCurrentValid) {
        return NextResponse.json(
          { success: false, message: "현재 인증 코드가 올바르지 않습니다." },
          { status: 400 }
        );
      }
    }

    if (!secret || typeof secret !== "string") {
      return NextResponse.json(
        { success: false, message: "보안키가 올바르지 않습니다." },
        { status: 400 }
      );
    }

    if (!code || typeof code !== "string" || code.trim().length !== 6) {
      return NextResponse.json(
        { success: false, message: "6자리 인증 코드를 올바르게 입력해주세요." },
        { status: 400 }
      );
    }

    const isValid = verifyTotpToken(secret, code.trim());
    if (!isValid) {
      return NextResponse.json(
        { success: false, message: "인증 코드가 올바르지 않거나 만료되었습니다." },
        { status: 400 }
      );
    }

    const encryptedSecret = encryptMfaSecret(secret);
    const backupCodes = generateBackupCodes();
    const backupCodeHashes = backupCodes.map(hashBackupCode);

    await adminDb.collection("Users").doc(authResult.uid).set(
      {
        mfa_enabled: true,
        mfa_secret: encryptedSecret,
        mfa_enrolled_at: new Date(),
      },
      { merge: true }
    );

    await adminDb.collection("Users").doc(authResult.uid).collection("Private").doc("security").set(
      { mfa_backup_code_hashes: backupCodeHashes },
      { merge: true }
    );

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
        message: "2차인증이 성공적으로 등록되었습니다.",
        backupCodes,
        refreshToken: true,
      },
      { status: 200 }
    );
  } catch (error: any) {
    return apiError(error);
  }
}
