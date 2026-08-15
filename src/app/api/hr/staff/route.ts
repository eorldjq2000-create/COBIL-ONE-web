import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { FieldValue } from "firebase-admin/firestore";
import { RankWeight } from "@/constants/rankWeight";
import { executeStaffUpdate } from "./staffUpdateExecutor";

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
    const hasHrPermission =
      isMaster ||
      isAdmin ||
      permissionLevel >= 80 ||
      userData.custom_permissions?.canViewHR === true ||
      userData.custom_permissions?.canViewAllPayroll === true;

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
      const targetBranch = targetUserDoc.data()?.branch;
      const callerBranch = userData.branch;
      if (targetBranch !== callerBranch) {
        return NextResponse.json({ error: "다른 지점 직원의 개별 권한을 수정할 수 없습니다." }, { status: 403 });
      }
    }

    // 허용된 키만 필터링하여 BOLA 2차 방어
    const allowedKeys = ["custom_permissions", "is_approved", "work_type", "rank", "employee_id"];
    const safeUpdates: any = {
      updated_at: FieldValue.serverTimestamp(),
    };

    for (const key of Object.keys(updates)) {
      if (allowedKeys.includes(key)) {
        safeUpdates[key] = updates[key];
      }
    }

    // employee_id 수정 시 권한 및 중복 검증
    if (safeUpdates.employee_id !== undefined) {
      const canManageEmpId = userData.custom_permissions?.canManageEmployeeId === true || isDirectorOrAbove;
      if (!canManageEmpId) {
        return NextResponse.json({ error: "사번 관리 권한이 없습니다." }, { status: 403 });
      }
      const newEmpId = String(safeUpdates.employee_id).trim();
      safeUpdates.employee_id = newEmpId;
      if (newEmpId) {
        const existingEmpSnap = await adminDb
          .collection("Users")
          .where("company_code", "==", company_code)
          .where("employee_id", "==", newEmpId)
          .get();

        const isDuplicate = existingEmpSnap.docs.some((d) => d.id !== targetUid);
        if (isDuplicate) {
          return NextResponse.json({ error: "이미 사용 중인 사번입니다." }, { status: 400 });
        }
      }
    }

    const restrictedWorkTypes = ["퇴직자", "프리랜서", "알바"];
    const prevWorkType = targetUserDoc.data()?.work_type;
    const newWorkType = safeUpdates.work_type !== undefined ? safeUpdates.work_type : prevWorkType;
    const isTargetRestricted = restrictedWorkTypes.includes(newWorkType);

    if (isTargetRestricted) {
      if (safeUpdates.rank && safeUpdates.rank !== "사원") {
        if (restrictedWorkTypes.includes(prevWorkType) && safeUpdates.work_type === undefined) {
          return NextResponse.json(
            { error: "퇴직자/프리랜서/알바는 직급을 변경할 수 없습니다." },
            { status: 400 }
          );
        }
        safeUpdates.rank = "사원";
      }
    }

    const isTransitioningToRestricted =
      !restrictedWorkTypes.includes(prevWorkType) && restrictedWorkTypes.includes(newWorkType);

    await executeStaffUpdate({
      adminDb,
      company_code,
      uid,
      targetUid,
      targetUserDoc,
      safeUpdates,
      updates,
      prevWorkType,
      isTransitioningToRestricted,
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("[SECURITY_LOG] HR Staff Update Error:", error);
    return NextResponse.json({ error: "Internal Server Error (Code: 500-HR)" }, { status: 500 });
  }
}
