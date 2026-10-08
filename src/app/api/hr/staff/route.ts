import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { FieldValue } from "firebase-admin/firestore";
import { RankWeight } from "@/constants/rankWeight";
import { executeStaffUpdate } from "./staffUpdateExecutor";
import { runStaffGuard } from "./guardRequest";
import { checkStaffEntryGate } from "./staffEntryGate";
import { RANK_PERMISSION_LEVELS } from "@/lib/noticePermission";
import { toKstDateString } from "@/lib/kst";
import { addDaysCivil } from "@/lib/hr/leaveEntitlement";
import { applyApprovalBranch } from "./approvalBranch";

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

    // 1. 입장 게이트 (canManagePermissions vs canWriteHR 분리 검증)
    const entryRes = checkStaffEntryGate({
      callerUserData: userData,
      updates,
      prevWorkType: targetUserDoc.data()?.work_type,
    });
    if (!entryRes.ok) {
      return NextResponse.json({ error: entryRes.error }, { status: entryRes.status });
    }

    const guardRes = await runStaffGuard(
      adminDb, company_code,
      { uid, role: userData.role, rank: userData.rank, branch: userData.branch, custom_permissions: userData.custom_permissions },
      targetUid, targetUserDoc.data(), updates
    );
    if (!guardRes.ok) {
      return NextResponse.json({ error: guardRes.error }, { status: guardRes.status });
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
    const allowedKeys = ["custom_permissions", "is_approved", "work_type", "rank", "employee_id", "join_date"];
    const safeUpdates: any = {
      updated_at: FieldValue.serverTimestamp(),
    };

    for (const key of Object.keys(updates)) {
      if (allowedKeys.includes(key)) {
        safeUpdates[key] = updates[key];
      }
    }

    const ab = await applyApprovalBranch(adminDb, company_code, targetUserDoc.data(), safeUpdates, body.approveBranchUid);
    if (!ab.ok) return NextResponse.json({ error: ab.error, code: ab.code }, { status: ab.status });

    // join_date 수정 시 권한(본인 수정 금지) 및 유효성 검증
    if (safeUpdates.join_date !== undefined) {
      if (targetUid === uid && !isMaster) {
        return NextResponse.json({ error: "본인 입사일은 수정할 수 없습니다." }, { status: 403 });
      }

      if (safeUpdates.join_date === null) {
        safeUpdates.join_date = null;
      } else if (typeof safeUpdates.join_date === 'string') {
        const dateStr = safeUpdates.join_date.trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
          return NextResponse.json({ error: "입사일 형식이 올바르지 않습니다. (YYYY-MM-DD)" }, { status: 400 });
        }
        const [y, m, d] = dateStr.split('-').map((v: string) => parseInt(v, 10));
        if (m < 1 || m > 12) {
          return NextResponse.json({ error: "유효하지 않은 월입니다." }, { status: 400 });
        }
        const isLeap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
        const maxDays = m === 2 ? (isLeap ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31;
        if (d < 1 || d > maxDays) {
          return NextResponse.json({ error: "해당 월에 존재하지 않는 일자입니다." }, { status: 400 });
        }
        const minDate = "1950-01-01";
        const todayKst = toKstDateString();
        const maxDate = addDaysCivil(todayKst, 31);
        if (dateStr < minDate || dateStr > maxDate) {
          return NextResponse.json(
            { error: "입사일은 1950-01-01부터 오늘 기준 31일 후 사이여야 합니다." },
            { status: 400 }
          );
        }
        safeUpdates.join_date = dateStr;
      } else {
        return NextResponse.json({ error: "입사일은 YYYY-MM-DD 형식의 문자열 또는 null이어야 합니다." }, { status: 400 });
      }
    }

    // employee_id 수정 시 권한 및 중복 검증
    if (safeUpdates.employee_id !== undefined) {
      const canManageEmpId = (userData.custom_permissions as Record<string, unknown> | undefined)?.canManageEmployeeId === true || isDirectorOrAbove;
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

    if (safeUpdates.rank !== undefined) {
      safeUpdates.permission_level = RANK_PERMISSION_LEVELS[safeUpdates.rank] ?? 1;
    }

    await executeStaffUpdate({
      adminDb,
      company_code,
      uid,
      callerRole: userData.role,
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
