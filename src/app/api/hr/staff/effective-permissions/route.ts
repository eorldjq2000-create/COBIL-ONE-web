import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { getEffectivePermissionBreakdown, WRITE_PERMISSION_KEYS } from "@/utils/permissions";
import { UserPermissions } from "@/contexts/AuthContext";

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || "인증 실패" }, { status: authResult.status || 401 });
    }

    const { searchParams } = new URL(req.url);
    const targetUid = searchParams.get("targetUid");

    if (!targetUid) {
      return NextResponse.json({ error: "targetUid가 필요합니다." }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const company_code = authResult.userData.company_code;

    // 대상 사용자가 존재하고 같은 회사인지 확인
    const targetUserDoc = await adminDb.collection("Users").doc(targetUid).get();
    if (!targetUserDoc.exists) {
      return NextResponse.json({ error: "대상 사용자를 찾을 수 없습니다." }, { status: 404 });
    }

    const targetUserData = targetUserDoc.data()!;
    if (targetUserData.company_code !== company_code) {
      return NextResponse.json({ error: "권한이 없습니다." }, { status: 403 });
    }

    const moduleKeys = Array.from(WRITE_PERMISSION_KEYS) as (keyof UserPermissions)[];
    
    const results = await Promise.all(
      moduleKeys.map(async (moduleKey) => {
        const breakdown = await getEffectivePermissionBreakdown(targetUid, company_code, moduleKey, adminDb);
        return {
          moduleKey,
          allowed: breakdown.allowed,
          source: breakdown.source,
        };
      })
    );

    return NextResponse.json({
      targetUid,
      userName: targetUserData.user_name || "직원",
      rank: targetUserData.rank || "-",
      permissions: results,
    });
  } catch (error: any) {
    console.error("[GET /api/hr/staff/effective-permissions] 오류:", error);
    return NextResponse.json({ error: error.message || "서버 내부 오류" }, { status: 500 });
  }
}
