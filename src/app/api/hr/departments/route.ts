import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { RankWeight } from '@/constants/rankWeight';
import { FieldValue } from 'firebase-admin/firestore';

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
 * Action Type: CREATE | UPDATE | DELETE | ASSIGN_MEMBERS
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
        const { dept_name, branch, head_uid } = body;
        if (!dept_name || !branch) {
          return NextResponse.json({ error: 'dept_name and branch are required' }, { status: 400 });
        }

        const permCheck = checkDepartmentPermission(userRole, userRank, userBranch, branch);
        if (!permCheck.allowed) {
          return NextResponse.json({ error: permCheck.reason }, { status: 403 });
        }

        const newDocRef = deptsColRef.doc();
        const member_uids = head_uid ? [head_uid] : [];

        await newDocRef.set({
          dept_name: dept_name.trim(),
          branch,
          head_uid: head_uid || null,
          member_uids,
          created_by: authUid,
          created_at: new Date().toISOString(),
        });

        // 부서장이 지정되었다면 해당 부서장의 Users 문서에도 dept_id 설정
        if (head_uid) {
          await db.collection('Users').doc(head_uid).update({
            dept_id: newDocRef.id,
          });
        }

        return NextResponse.json({ success: true, dept_id: newDocRef.id });
      }

      case 'UPDATE': {
        const { dept_id, dept_name, head_uid } = body;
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

        const updateData: Record<string, any> = {};
        if (dept_name !== undefined) {
          updateData.dept_name = dept_name.trim();
        }
        if (head_uid !== undefined) {
          updateData.head_uid = head_uid || null;
        }

        await deptDocRef.set(updateData, { merge: true });

        // 부서장이 추가되거나 기존 member_uids에 없던 경우 member_uids에도 포함시키고 Users에도 dept_id 설정
        if (head_uid) {
          const currentMembers: string[] = deptData.member_uids || [];
          if (!currentMembers.includes(head_uid)) {
            await deptDocRef.set({ member_uids: [...currentMembers, head_uid] }, { merge: true });
            await db.collection('Users').doc(head_uid).update({ dept_id });
          }
        }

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

        // 1. 해당 부서 소속이던 모든 Users 문서에서 dept_id 제거 (FieldPath.delete())
        const usersSnap = await db.collection('Users').where('dept_id', '==', dept_id).get();
        const batch = db.batch();

        usersSnap.docs.forEach((uDoc) => {
          batch.update(uDoc.ref, { dept_id: FieldValue.delete() });
        });

        // 2. 부서 문서 삭제
        batch.delete(deptDocRef);
        await batch.commit();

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

        // 1) 새로 추가된 직원들:
        // 타 부서에 속해있었다면 그 부서의 member_uids에서 제거해야 함
        for (const addedUid of addedUids) {
          const userDoc = await db.collection('Users').doc(addedUid).get();
          if (userDoc.exists) {
            const uData = userDoc.data()!;
            if (uData.dept_id && uData.dept_id !== dept_id) {
              const otherDeptRef = deptsColRef.doc(uData.dept_id);
              const otherDeptDoc = await otherDeptRef.get();
              if (otherDeptDoc.exists) {
                const otherBranch = otherDeptDoc.data()!.branch;
                // 타 지점 부서 수정을 위한 권한 체크 (교차-지점 권한 우회 차단)
                const otherPermCheck = checkDepartmentPermission(userRole, userRank, userBranch, otherBranch);
                if (!otherPermCheck.allowed) {
                  return NextResponse.json(
                    { error: `타 지점 부서(${otherDeptDoc.data()!.dept_name || '이전 부서'})의 멤버 변경 권한이 없습니다.` },
                    { status: 403 }
                  );
                }

                const otherMembers: string[] = otherDeptDoc.data()!.member_uids || [];
                const updatedMembers = otherMembers.filter((m) => m !== addedUid);
                batch.update(otherDeptRef, { member_uids: updatedMembers });
              }
            }
          }
          // 대상 사용자의 dept_id를 현재 dept_id로 설정
          batch.update(db.collection('Users').doc(addedUid), { dept_id });
        }

        // 2) 제외된 직원들: Users 문서에서 dept_id 제거
        for (const removedUid of removedUids) {
          batch.update(db.collection('Users').doc(removedUid), { dept_id: FieldValue.delete() });
        }

        // 3) 부서 문서의 member_uids 필드 업데이트
        batch.update(deptDocRef, { member_uids });

        await batch.commit();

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
