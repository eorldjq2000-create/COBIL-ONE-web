import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { RankWeight, RankType } from "@/constants/rankWeight";
import { apiError } from "@/lib/apiErrorResponse";

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (!authResult.uid) {
      return NextResponse.json(
        { error: authResult.error || "Unauthorized" },
        { status: authResult.status || 401 }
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

    await adminDb.collection("Users").doc(authResult.uid).update({
      mfa_enabled: false,
      mfa_secret: null,
      mfa_enrolled_at: null,
    });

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
