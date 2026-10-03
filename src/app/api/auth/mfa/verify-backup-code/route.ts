import { NextRequest, NextResponse } from "next/server";
import { verifyUser, resolveUidFromRequest } from "@/lib/api-auth";
import { adminApp, getAdminDb } from "@/lib/firebase-admin";
import { getAuth } from "firebase-admin/auth";
import { apiError } from "@/lib/apiErrorResponse";
import { checkRateLimit } from "@/lib/rateLimit";
import { hashBackupCode } from "@/lib/mfaBackupCodes";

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

    const rateLimit = await checkRateLimit(`mfa_backup_${authResult.uid}`, 5, 900);
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: "너무 많은 인증 시도가 있었습니다. 15분 후 다시 시도해주세요." },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { code } = body;

    if (!code || typeof code !== "string" || code.trim().length === 0) {
      return NextResponse.json(
        { success: false, message: "백업 코드를 입력해주세요." },
        { status: 400 }
      );
    }

    const adminDb = getAdminDb();
    const result = await adminDb.runTransaction(async (transaction) => {
      const secDocRef = adminDb.collection("Users").doc(authResult.uid).collection("Private").doc("security");
      const secDoc = await transaction.get(secDocRef);

      if (!secDoc.exists) {
        return { success: false };
      }

      const backupCodeHashes: string[] = secDoc.data()?.mfa_backup_code_hashes || [];
      const inputHash = hashBackupCode(code);

      const index = backupCodeHashes.indexOf(inputHash);
      if (index === -1) {
        return { success: false };
      }

      // Remove used hash (one-time use) atomically
      const updatedHashes = [...backupCodeHashes];
      updatedHashes.splice(index, 1);
      transaction.set(secDocRef, { mfa_backup_code_hashes: updatedHashes }, { merge: true });

      return {
        success: true,
        remainingCodesCount: updatedHashes.length,
      };
    });

    if (!result.success) {
      return NextResponse.json(
        { success: false, message: "유효하지 않거나 이미 사용된 코드입니다." },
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
        remainingCodesCount: result.remainingCodesCount,
        message: "백업 코드로 인증되었습니다.",
      },
      { status: 200 }
    );
  } catch (error: any) {
    return apiError(error);
  }
}
