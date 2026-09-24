import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { RankWeight, RankType } from "@/constants/rankWeight";
import { apiError } from "@/lib/apiErrorResponse";
import { checkRateLimit } from "@/lib/rateLimit";
import { verifyCurrentMfaCode } from "@/lib/mfaCurrentCode";

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (!authResult.uid) {
      return NextResponse.json(
        { error: authResult.error || "Unauthorized" },
        { status: authResult.status || 401 }
      );
    }

    const rateLimit = await checkRateLimit(`mfa_unenroll_${authResult.uid}`, 5, 900);
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: "너무 많은 인증 시도가 있었습니다. 15분 후 다시 시도해주세요." },
        { status: 429 }
      );
    }

    const adminDb = getAdminDb();
    const userDoc = await adminDb.collection("Users").doc(authResult.uid).get();
    const userData = userDoc.data();

    if (!userData) {
      return NextResponse.json(
        { success: false, message: "사용자 정보를 찾을 수 없습니다." },
        { status: 404 }
      );
    }

    const rank = (userData.rank || "사원") as RankType;
    const weight = RankWeight[rank] || 0;
    const isMandatory = weight >= 80 || userData.role === "master";

    if (isMandatory) {
      return NextResponse.json(
        { success: false, message: "지점장 이상 또는 마스터 계정은 2차인증 해제가 불가능합니다." },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { code } = body;

    if (!code || typeof code !== "string" || code.trim().length === 0) {
      return NextResponse.json(
        { success: false, message: "인증 코드를 입력해주세요." },
        { status: 400 }
      );
    }

    const isCurrentValid = await verifyCurrentMfaCode(adminDb, authResult.uid, code.trim());
    if (!isCurrentValid) {
      return NextResponse.json(
        { success: false, message: "인증 코드가 올바르지 않거나 만료되었습니다." },
        { status: 400 }
      );
    }

    await adminDb.collection("Users").doc(authResult.uid).update({
      mfa_enabled: false,
      mfa_secret: null,
      mfa_enrolled_at: null,
    });

    await adminDb
      .collection("Users")
      .doc(authResult.uid)
      .collection("Private")
      .doc("security")
      .set({ mfa_backup_code_hashes: [] }, { merge: true });

    return NextResponse.json(
      {
        success: true,
        message: "2차인증 해제가 완료되었습니다.",
      },
      { status: 200 }
    );
  } catch (error: any) {
    return apiError(error);
  }
}
