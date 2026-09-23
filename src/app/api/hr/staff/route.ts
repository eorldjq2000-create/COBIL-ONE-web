import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { FieldValue } from "firebase-admin/firestore";
import { RankWeight } from "@/constants/rankWeight";
import { executeStaffUpdate } from "./staffUpdateExecutor";

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || "Unauthorized" }, { status: auth.status || 401 });
    }

    const uid = auth.uid;
    const adminDb = getAdminDb();
    const userData = auth.userData;
    const company_code = userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: "No company associated" }, { status: 400 });
    }

    const isMaster = userData.role === "master";
    const isAdmin = userData.role === "admin";
    const permissionLevel = userData.permission_level || 10;
    const customPermissions = (userData.custom_permissions || {}) as Record<string, any>;
    const hasHrPermission =
      isMaster ||
      isAdmin ||
      permissionLevel >= 80 ||
      customPermissions.canViewHR === true ||
      customPermissions.canViewAllPayroll === true;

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
      const canManageEmpId = customPermissions.canManageEmployeeId === true || isDirectorOrAbove;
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
    return apiError(error);
  }
}
