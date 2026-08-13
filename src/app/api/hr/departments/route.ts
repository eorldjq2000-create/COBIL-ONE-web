import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { RankWeight } from '@/constants/rankWeight';
import { FieldValue } from 'firebase-admin/firestore';
import { WRITE_PERMISSION_KEYS } from '@/utils/permissions';
import { logWORMEvent } from '@/lib/audit/wormLogger';

/**
 * 지점 권한 체크 헬퍼
 * - 지점장 (RankWeight === 지점장(80)): 본인 지점만 관리 가능
 * - 이사 이상 (RankWeight >= 이사(90)) 또는 master role: 모든 지점 관리 가능
 */
function checkDepartmentPermission(
  userRole: string | undefined,
  userRank: string | undefined,
  userBranch: string | undefined,
  targetBranch: string
): { allowed: boolean; reason?: string } {
  const isMaster = userRole === 'master';
  const weight = RankWeight[userRank as keyof typeof RankWeight] ?? 0;
  const isDirectorOrAbove = isMaster || weight >= RankWeight['이사'];
  const isBranchManager = weight === RankWeight['지점장'];

  if (isDirectorOrAbove) {
    return { allowed: true };
  }

  if (isBranchManager) {
    if (userBranch && userBranch === targetBranch) {
      return { allowed: true };
    }
    return { allowed: false, reason: '지점장은 본인 지점의 부서만 관리할 수 있습니다.' };
  }

  return { allowed: false, reason: '부서 관리 권한이 없습니다. (지점장 또는 이사 이상만 가능)' };
}

/**
 * POST /api/hr/departments
 * Action Type: CREATE | UPDATE | DELETE | ASSIGN_MEMBERS | UPDATE_ALLOWED_MODULES
 */
export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { uid: authUid, userData } = authResult;
    const company_code = userData.company_code;
    const userRole = userData.role;
    const userRank = userData.rank;
    const userBranch = userData.branch;

    const body = await req.json();
    const { action } = body;

    if (!action) {
      return NextResponse.json({ error: 'action parameter is required' }, { status: 400 });
    }

    const db = getAdminDb();
    const deptsColRef = db.collection('Companies').doc(company_code).collection('Departments');

    switch (action) {
      case 'CREATE': {
        const { dept_name, branch, head_uid, executive_uid, allowed_modules } = body;
        if (!dept_name || !branch) {
          return NextResponse.json({ error: 'dept_name and branch are required' }, { status: 400 });
        }

        if (allowed_modules !== undefined && Array.isArray(allowed_modules)) {
          const invalidKey = allowed_modules.find((key: string) => !WRITE_PERMISSION_KEYS.has(key as any));
          if (invalidKey) {
            return NextResponse.json({ error: `유효하지 않은 허용 모듈 키입니다: ${invalidKey}` }, { status: 400 });
          }
        }

        const permCheck = checkDepartmentPermission(userRole, userRank, userBranch, branch);
        if (!permCheck.allowed) {
          return NextResponse.json({ error: permCheck.reason }, { status: 403 });
        }

        const newDocRef = deptsColRef.doc();
        const member_uids = head_uid ? [head_uid] : [];

        const newDeptData = {
          dept_name: dept_name.trim(),
          branch,
          head_uid: head_uid || null,
          executive_uid: executive_uid || null,
          member_uids,
          allowed_modules: Array.isArray(allowed_modules) ? allowed_modules : [],
          created_by: authUid,
          created_at: new Date().toISOString(),
        };

        await newDocRef.set(newDeptData);

        // 부서장이 지정되었다면 해당 부서장의 Users 문서에 dept_ids 및 dept_id 정리
        if (head_uid) {
          const userDoc = await db.collection('Users').doc(head_uid).get();
          if (userDoc.exists) {
            const uData = userDoc.data()!;
            const existingDeptIds: string[] = Array.isArray(uData.dept_ids)
              ? uData.dept_ids
              : uData.dept_id
              ? [uData.dept_id]
              : [];
            const nextDeptIds = Array.from(new Set([...existingDeptIds, newDocRef.id]));
            await db.collection('Users').doc(head_uid).update({
              dept_ids: nextDeptIds,
              dept_id: FieldValue.delete(),
            });
          }
        }

        // WORM 감사 로그
        await logWORMEvent({
          company_code,
          operator_uid: authUid,
          actionType: 'CREATE',
          targetModule: 'Departments',
          targetId: newDocRef.id,
          changesBefore: null,
          changesAfter: newDeptData,
        });

        return NextResponse.json({ success: true, dept_id: newDocRef.id });
      }

      case 'UPDATE': {
        const { dept_id, dept_name, head_uid, executive_uid, allowed_modules } = body;
        if (!dept_id) {
          return NextResponse.json({ error: 'dept_id is required' }, { status: 400 });
        }

        if (allowed_modules !== undefined && Array.isArray(allowed_modules)) {
          const invalidKey = allowed_modules.find((key: string) => !WRITE_PERMISSION_KEYS.has(key as any));
          if (invalidKey) {
            return NextResponse.json({ error: `유효하지 않은 허용 모듈 키입니다: ${invalidKey}` }, { status: 400 });
          }
        }

        const deptDocRef = deptsColRef.doc(dept_id);
        const deptDoc = await deptDocRef.get();
        if (!deptDoc.exists) {
          return NextResponse.json({ error: '부서를 찾을 수 없습니다.' }, { status: 404 });
        }

        const deptData = deptDoc.data()!;
        const targetBranch = deptData.branch;

        const permCheck = checkDepartmentPermission(userRole, userRank, userBranch, targetBranch);
        if (!permCheck.allowed) {
          return NextResponse.json({ error: permCheck.reason }, { status: 403 });
        }

        const updateData: Record<string, any> = {};
        if (dept_name !== undefined) {
          updateData.dept_name = dept_name.trim();
        }
        if (head_uid !== undefined) {
          updateData.head_uid = head_uid || null;
        }
        if (executive_uid !== undefined) {
          updateData.executive_uid = executive_uid || null;
        }
        if (allowed_modules !== undefined && Array.isArray(allowed_modules)) {
          updateData.allowed_modules = allowed_modules;
        }

        await deptDocRef.set(updateData, { merge: true });

        // 부서장이 추가되거나 기존 member_uids에 없던 경우 member_uids에도 포함시키고 Users에도 dept_ids 업데이트
        if (head_uid) {
          const currentMembers: string[] = deptData.member_uids || [];
          if (!currentMembers.includes(head_uid)) {
            await deptDocRef.set({ member_uids: [...currentMembers, head_uid] }, { merge: true });
          }

          const userDoc = await db.collection('Users').doc(head_uid).get();
          if (userDoc.exists) {
            const uData = userDoc.data()!;
            const existingDeptIds: string[] = Array.isArray(uData.dept_ids)
              ? uData.dept_ids
              : uData.dept_id
              ? [uData.dept_id]
              : [];
            const nextDeptIds = Array.from(new Set([...existingDeptIds, dept_id]));
            await db.collection('Users').doc(head_uid).update({
              dept_ids: nextDeptIds,
              dept_id: FieldValue.delete(),
            });
          }
        }

        const updatedDoc = await deptDocRef.get();

        // WORM 감사 로그
        await logWORMEvent({
          company_code,
          operator_uid: authUid,
          actionType: 'UPDATE',
          targetModule: 'Departments',
          targetId: dept_id,
          changesBefore: deptData,
          changesAfter: updatedDoc.data()!,
        });

        return NextResponse.json({ success: true });
      }

      case 'UPDATE_ALLOWED_MODULES': {
        const { dept_id, allowed_modules } = body as { dept_id: string; allowed_modules: string[] };
        if (!dept_id || !Array.isArray(allowed_modules)) {
          return NextResponse.json({ error: 'dept_id and allowed_modules array are required' }, { status: 400 });
        }

        const invalidKey = allowed_modules.find((key: string) => !WRITE_PERMISSION_KEYS.has(key as any));
        if (invalidKey) {
          return NextResponse.json({ error: `유효하지 않은 허용 모듈 키입니다: ${invalidKey}` }, { status: 400 });
        }

        const deptDocRef = deptsColRef.doc(dept_id);
        const deptDoc = await deptDocRef.get();
        if (!deptDoc.exists) {
          return NextResponse.json({ error: '부서를 찾을 수 없습니다.' }, { status: 404 });
        }

        const deptData = deptDoc.data()!;
        const targetBranch = deptData.branch;

        const permCheck = checkDepartmentPermission(userRole, userRank, userBranch, targetBranch);
        if (!permCheck.allowed) {
          return NextResponse.json({ error: permCheck.reason }, { status: 403 });
        }

        await deptDocRef.update({ allowed_modules });
        const updatedDoc = await deptDocRef.get();

        // WORM 감사 로그
        await logWORMEvent({
          company_code,
          operator_uid: authUid,
          actionType: 'UPDATE_ALLOWED_MODULES',
          targetModule: 'Departments',
          targetId: dept_id,
          changesBefore: { allowed_modules: deptData.allowed_modules || [] },
          changesAfter: { allowed_modules: updatedDoc.data()!.allowed_modules },
        });

        return NextResponse.json({ success: true });
      }

      case 'DELETE': {
        const { dept_id } = body;
        if (!dept_id) {
          return NextResponse.json({ error: 'dept_id is required' }, { status: 400 });
        }

        const deptDocRef = deptsColRef.doc(dept_id);
        const deptDoc = await deptDocRef.get();
        if (!deptDoc.exists) {
          return NextResponse.json({ error: '부서를 찾을 수 없습니다.' }, { status: 404 });
        }

        const deptData = deptDoc.data()!;
        const targetBranch = deptData.branch;

        const permCheck = checkDepartmentPermission(userRole, userRank, userBranch, targetBranch);
        if (!permCheck.allowed) {
          return NextResponse.json({ error: permCheck.reason }, { status: 403 });
        }

        const batch = db.batch();

        // 1. dept_ids 배열에 dept_id가 들어있는 유저들에서 dept_id 제거 (마이그레이션 포함: dept_id 필드도 삭제)
        const usersSnapIds = await db.collection('Users').where('dept_ids', 'array-contains', dept_id).get();
        usersSnapIds.docs.forEach((uDoc) => {
          const uData = uDoc.data();
          const currentDeptIds: string[] = Array.isArray(uData.dept_ids) ? uData.dept_ids : [];
          const nextDeptIds = currentDeptIds.filter((id) => id !== dept_id);
          batch.update(uDoc.ref, {
            dept_ids: nextDeptIds,
            dept_id: FieldValue.delete(),
          });
        });

        // 2. 혹시 아직 dept_ids 마이그레이션이 안 되어 단일 dept_id만 갖고 있던 유저들 처리
        const legacyUsersSnap = await db.collection('Users').where('dept_id', '==', dept_id).get();
        legacyUsersSnap.docs.forEach((uDoc) => {
          const uData = uDoc.data();
          const existingDeptIds: string[] = Array.isArray(uData.dept_ids)
            ? uData.dept_ids
            : [];
          const nextDeptIds = existingDeptIds.filter((id) => id !== dept_id);
          batch.update(uDoc.ref, {
            dept_ids: nextDeptIds,
            dept_id: FieldValue.delete(),
          });
        });

        // 3. 부서 문서 삭제
        batch.delete(deptDocRef);
        await batch.commit();

        // WORM 감사 로그
        await logWORMEvent({
          company_code,
          operator_uid: authUid,
          actionType: 'DELETE',
          targetModule: 'Departments',
          targetId: dept_id,
          changesBefore: deptData,
          changesAfter: null,
        });

        return NextResponse.json({ success: true });
      }

      case 'ASSIGN_MEMBERS': {
        const { dept_id, member_uids } = body as { dept_id: string; member_uids: string[] };
        if (!dept_id || !Array.isArray(member_uids)) {
          return NextResponse.json({ error: 'dept_id and member_uids array are required' }, { status: 400 });
        }

        const deptDocRef = deptsColRef.doc(dept_id);
        const deptDoc = await deptDocRef.get();
        if (!deptDoc.exists) {
          return NextResponse.json({ error: '부서를 찾을 수 없습니다.' }, { status: 404 });
        }

        const deptData = deptDoc.data()!;
        const targetBranch = deptData.branch;

        const permCheck = checkDepartmentPermission(userRole, userRank, userBranch, targetBranch);
        if (!permCheck.allowed) {
          return NextResponse.json({ error: permCheck.reason }, { status: 403 });
        }

        const oldMemberUids: string[] = deptData.member_uids || [];
        const newMemberSet = new Set(member_uids);

        // 추가된 직원과 제외된 직원
        const addedUids = member_uids.filter((uid) => !oldMemberUids.includes(uid));
        const removedUids = oldMemberUids.filter((uid) => !newMemberSet.has(uid));

        const batch = db.batch();

        // 다중 소속 지원:
        // 1) 새로 추가된 직원들: 기존 부서에서 자동 제거하지 않음!
        // 해당 직원의 Users 문서에 dept_ids 배열에 dept_id 추가 + 레거시 dept_id 필드 삭제
        for (const addedUid of addedUids) {
          const userDoc = await db.collection('Users').doc(addedUid).get();
          if (userDoc.exists) {
            const uData = userDoc.data()!;
            const existingDeptIds: string[] = Array.isArray(uData.dept_ids)
              ? uData.dept_ids
              : uData.dept_id
              ? [uData.dept_id]
              : [];
            const nextDeptIds = Array.from(new Set([...existingDeptIds, dept_id]));
            batch.update(userDoc.ref, {
              dept_ids: nextDeptIds,
              dept_id: FieldValue.delete(),
            });
          }
        }

        // 2) 이 부서에서 제외된 직원들: Users 문서의 dept_ids 배열에서 dept_id 제거 + 레거시 dept_id 필드 삭제
        for (const removedUid of removedUids) {
          const userDoc = await db.collection('Users').doc(removedUid).get();
          if (userDoc.exists) {
            const uData = userDoc.data()!;
            const existingDeptIds: string[] = Array.isArray(uData.dept_ids)
              ? uData.dept_ids
              : uData.dept_id
              ? [uData.dept_id]
              : [];
            const nextDeptIds = existingDeptIds.filter((id) => id !== dept_id);
            batch.update(userDoc.ref, {
              dept_ids: nextDeptIds,
              dept_id: FieldValue.delete(),
            });
          }
        }

        // 3) 부서 문서의 member_uids 필드 업데이트
        batch.update(deptDocRef, { member_uids });

        await batch.commit();

        const updatedDoc = await deptDocRef.get();

        // WORM 감사 로그
        await logWORMEvent({
          company_code,
          operator_uid: authUid,
          actionType: 'ASSIGN_MEMBERS',
          targetModule: 'Departments',
          targetId: dept_id,
          changesBefore: { member_uids: oldMemberUids },
          changesAfter: { member_uids: updatedDoc.data()!.member_uids },
        });

        return NextResponse.json({ success: true });
      }

      default:
        return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
    }
  } catch (error: any) {
    console.error('[Departments API Error]', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

