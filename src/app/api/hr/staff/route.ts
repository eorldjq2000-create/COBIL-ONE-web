import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { FieldValue } from "firebase-admin/firestore";
import { RankWeight } from "@/constants/rankWeight";
import { logWORMEvent } from "@/lib/audit/wormLogger";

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
    const allowedKeys = ["custom_permissions", "is_approved", "work_type", "rank", "employee_id"];
    const safeUpdates: any = {
      updated_at: FieldValue.serverTimestamp()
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
        const existingEmpSnap = await adminDb.collection("Users")
          .where("company_code", "==", company_code)
          .where("employee_id", "==", newEmpId)
          .get();
        
        const isDuplicate = existingEmpSnap.docs.some(d => d.id !== targetUid);
        if (isDuplicate) {
          return NextResponse.json({ error: "이미 사용 중인 사번입니다." }, { status: 400 });
        }
      }
    }

    const restrictedWorkTypes = ['퇴직자', '프리랜서', '알바'];
    const prevWorkType = targetUserDoc.data()?.work_type;
    const newWorkType = safeUpdates.work_type !== undefined ? safeUpdates.work_type : prevWorkType;
    const isTargetRestricted = restrictedWorkTypes.includes(newWorkType);

    // 1) work_type이 저 3개 중 하나로 이미 유지되거나 신규 지정되었는데 rank를 사원 외로 변경 시도
    if (isTargetRestricted) {
      if (safeUpdates.rank && safeUpdates.rank !== '사원') {
        if (restrictedWorkTypes.includes(prevWorkType) && safeUpdates.work_type === undefined) {
          // 이미 제한 상태에서 rank만 사원 외로 변경 시도 -> 400 에러
          return NextResponse.json(
            { error: "퇴직자/프리랜서/알바는 직급을 변경할 수 없습니다." },
            { status: 400 }
          );
        }
        // 신규로 3개 상태로 지정되었거나 work_type도 변경된 경우 -> rank 강제 사원
        safeUpdates.rank = '사원';
      }
    }

    // 2) work_type이 새롭게 저 3개 상태 중 하나로 "전환"되는 경우
    const isTransitioningToRestricted = !restrictedWorkTypes.includes(prevWorkType) && restrictedWorkTypes.includes(newWorkType);

    const batch = adminDb.batch();

    const changesBefore: any = {
      rank: targetUserDoc.data()?.rank,
      work_type: prevWorkType,
      dept_ids: targetUserDoc.data()?.dept_ids,
      custom_permissions: targetUserDoc.data()?.custom_permissions
    };

    if (isTransitioningToRestricted) {
      safeUpdates.rank = '사원';
      safeUpdates.dept_ids = [];
      safeUpdates.custom_permissions = FieldValue.delete();

      // 소속 부서들 cleanup
      const prevDeptIds: string[] = Array.isArray(targetUserDoc.data()?.dept_ids) ? targetUserDoc.data()?.dept_ids : [];
      if (prevDeptIds.length > 0) {
        const chunkSize = 10;
        for (let i = 0; i < prevDeptIds.length; i += chunkSize) {
          const chunk = prevDeptIds.slice(i, i + chunkSize);
          const deptDocs = await adminDb.collection("Companies").doc(company_code)
            .collection("Departments").where("__name__", "in", chunk).get();
          
          deptDocs.forEach(dDoc => {
            const dData = dDoc.data();
            const memberUids: string[] = dData.member_uids || [];
            const updatedMembers = memberUids.filter(u => u !== targetUid);
            const deptUpdate: any = { member_uids: updatedMembers };
            if (dData.head_uid === targetUid) {
              deptUpdate.head_uid = null;
            }
            batch.update(dDoc.ref, deptUpdate);
          });
        }
      }
    }

    batch.update(targetUserRef, safeUpdates);
    await batch.commit();

    const updatedTargetDoc = await targetUserRef.get();
    const changesAfter: any = {
      rank: updatedTargetDoc.data()?.rank,
      work_type: updatedTargetDoc.data()?.work_type,
      dept_ids: updatedTargetDoc.data()?.dept_ids,
      custom_permissions: updatedTargetDoc.data()?.custom_permissions
    };

    // WORM 감사 로그 기록
    if (isTransitioningToRestricted) {
      await logWORMEvent({
        company_code,
        operator_uid: uid,
        actionType: 'UPDATE',
        targetModule: 'Users',
        targetId: targetUid,
        changesBefore,
        changesAfter
      });
    } else if (updates.custom_permissions !== undefined) {
      await logWORMEvent({
        company_code,
        operator_uid: uid,
        actionType: 'UPDATE',
        targetModule: 'CustomPermissions',
        targetId: targetUid,
        changesBefore: { custom_permissions: targetUserDoc.data()?.custom_permissions },
        changesAfter: { custom_permissions: updates.custom_permissions }
      });
    }

    // 레거시 감사 로그 (Audit Trail)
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
