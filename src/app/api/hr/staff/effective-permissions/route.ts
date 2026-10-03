import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { getEffectivePermissionBreakdownBatch, WRITE_PERMISSION_KEYS } from "@/utils/permissions";
import { canManageHrServer } from "@/utils/permissions/serverPermissions";
import { UserPermissions } from "@/contexts/AuthContext";

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || "Unauthorized" }, { status: authResult.status || 401 });
    }

    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const targetUid = searchParams.get("targetUid");

    if (!targetUid) {
      return NextResponse.json({ error: "targetUid가 필요합니다." }, { status: 400 });
    }

    const callerUid = authResult.uid;
    const isSelf = callerUid === targetUid;
    const isMasterOrAdmin = authResult.userData.role === 'master' || authResult.userData.role === 'admin';
    const canManageHr = canManageHrServer(authResult.userData);

    if (!isSelf && !isMasterOrAdmin && !canManageHr) {
      return NextResponse.json({ error: "권한이 없습니다." }, { status: 403 });
    }

    const adminDb = getAdminDb();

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
    
    const results = await getEffectivePermissionBreakdownBatch(targetUid, company_code, moduleKeys, adminDb);

    return NextResponse.json({
      targetUid,
      userName: targetUserData.user_name || "직원",
      rank: targetUserData.rank || "-",
      permissions: results,
    });
  } catch (error: any) {
    return apiError(error);
  }
}
