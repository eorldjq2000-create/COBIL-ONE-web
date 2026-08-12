import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { FieldValue } from "firebase-admin/firestore";
import { RankWeight } from "@/constants/rankWeight";

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const token = authHeader.split("Bearer ")[1];
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "";
    
    let decodedToken;
    try {
      decodedToken = await verifyFirebaseIdToken(token, projectId);
    } catch (e) {
      return NextResponse.json({ error: "Invalid token" }, { status: 401 });
    }

    const uid = decodedToken.uid;
    const adminDb = getAdminDb();

    const userDoc = await adminDb.collection("Users").doc(uid).get();
    if (!userDoc.exists) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    const userData = userDoc.data()!;
    const company_code = userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: "No company associated" }, { status: 400 });
    }

    const isMaster = userData.role === "master";
    const isAdmin = userData.role === "admin";
    const permissionLevel = userData.permission_level || 10;
    const hasHrPermission = isMaster || isAdmin || permissionLevel >= 80 || userData.custom_permissions?.canViewHR === true || userData.custom_permissions?.canViewAllPayroll === true;

    if (!hasHrPermission) {
      return NextResponse.json({ error: "HR 관리 권한이 없습니다." }, { status: 403 });
    }

    const body = await request.json();
    const { targetUid, updates } = body;

    if (!targetUid || !updates) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }

    const targetUserRef = adminDb.collection("Users").doc(targetUid);
    const targetUserDoc = await targetUserRef.get();
    if (!targetUserDoc.exists) {
      return NextResponse.json({ error: "Target user not found" }, { status: 404 });
    }
    
    if (targetUserDoc.data()?.company_code !== company_code) {
      return NextResponse.json({ error: "타 회사 직원은 수정할 수 없습니다." }, { status: 403 });
    }

    // 지점장 스코프 체크: 이사/대표/master가 아닌 지점장은 자기 지점 소속 직원만 편집 가능
    const callerRankWeight = RankWeight[userData.rank as keyof typeof RankWeight] ?? 0;
    const isDirectorOrAbove = isMaster || isAdmin || callerRankWeight >= 90;
    if (!isDirectorOrAbove) {
      // 지점장(80) 이하: 대상 직원의 branch가 본인과 같아야 함
      const targetBranch = targetUserDoc.data()?.branch;
      const callerBranch = userData.branch;
      if (targetBranch !== callerBranch) {
        return NextResponse.json({ error: "다른 지점 직원의 개별 권한을 수정할 수 없습니다." }, { status: 403 });
      }
    }

    // 허용된 키만 필터링하여 BOLA 2차 방어
    const allowedKeys = ["custom_permissions", "is_approved", "work_type", "rank"];
    const safeUpdates: any = {
      updated_at: FieldValue.serverTimestamp()
    };
    
    for (const key of Object.keys(updates)) {
      if (allowedKeys.includes(key)) {
        safeUpdates[key] = updates[key];
      }
    }

    await targetUserRef.update(safeUpdates);

    // 감사 로그 (Audit Trail)
    const auditRef = adminDb.collection("Companies").doc(company_code).collection("AuditTrailLogs").doc();
    await auditRef.set({
      event_type: "UPDATE_STAFF",
      operator_id: uid,
      target_uid: targetUid,
      changes: safeUpdates,
      timestamp: FieldValue.serverTimestamp()
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("[SECURITY_LOG] HR Staff Update Error:", error);
    return NextResponse.json({ error: "Internal Server Error (Code: 500-HR)" }, { status: 500 });
  }
}
