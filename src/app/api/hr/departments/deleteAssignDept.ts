import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { checkDepartmentPermission } from './permissionHelper';

interface AuthContext {
  authUid: string;
  company_code: string;
  userRole?: string;
  userRank?: string;
  userBranch?: string;
}

export async function handleDeleteDepartment(body: any, ctx: AuthContext) {
  const { dept_id } = body;
  if (!dept_id) return { status: 400, data: { error: 'dept_id is required' } };

  const db = getAdminDb();
  const deptDocRef = db.collection('Companies').doc(ctx.company_code).collection('Departments').doc(dept_id);
  const deptDoc = await deptDocRef.get();
  if (!deptDoc.exists) return { status: 404, data: { error: '부서를 찾을 수 없습니다.' } };

  const deptData = deptDoc.data()!;
  const targetBranch = deptData.branch;
  const permCheck = checkDepartmentPermission(ctx.userRole, ctx.userRank, ctx.userBranch, targetBranch);
  if (!permCheck.allowed) return { status: 403, data: { error: permCheck.reason } };

  const batch = db.batch();

  // 1. dept_ids 배열에 dept_id가 들어있는 유저들에서 dept_id 제거
  const usersSnapIds = await db.collection('Users').where('dept_ids', 'array-contains', dept_id).get();
  usersSnapIds.docs.forEach((uDoc) => {
    const uData = uDoc.data();
    const currentDeptIds: string[] = Array.isArray(uData.dept_ids) ? uData.dept_ids : [];
    const nextDeptIds = currentDeptIds.filter((id) => id !== dept_id);
    batch.update(uDoc.ref, { dept_ids: nextDeptIds, dept_id: FieldValue.delete() });
  });

  // 2. 레거시 단일 dept_id 유저 처리
  const legacyUsersSnap = await db.collection('Users').where('dept_id', '==', dept_id).get();
  legacyUsersSnap.docs.forEach((uDoc) => {
    const uData = uDoc.data();
    const existingDeptIds: string[] = Array.isArray(uData.dept_ids) ? uData.dept_ids : [];
    const nextDeptIds = existingDeptIds.filter((id) => id !== dept_id);
    batch.update(uDoc.ref, { dept_ids: nextDeptIds, dept_id: FieldValue.delete() });
  });

  // 3. 부서 문서 삭제
  batch.delete(deptDocRef);
  await batch.commit();

  try {
    await logWORMEvent({
      company_code: ctx.company_code,
      operator_uid: ctx.authUid,
      actionType: 'DELETE',
      targetModule: 'Departments',
      targetId: dept_id,
      changesBefore: deptData,
      changesAfter: null,
    });
  } catch (e) {
    console.error('[WORM] Delete department log failed:', e);
  }

  return { status: 200, data: { success: true } };
}

export async function handleAssignMembers(body: any, ctx: AuthContext) {
  const { dept_id, member_uids } = body as { dept_id: string; member_uids: string[] };
  if (!dept_id || !Array.isArray(member_uids)) {
    return { status: 400, data: { error: 'dept_id and member_uids array are required' } };
  }

  const db = getAdminDb();
  const deptDocRef = db.collection('Companies').doc(ctx.company_code).collection('Departments').doc(dept_id);
  const deptDoc = await deptDocRef.get();
  if (!deptDoc.exists) return { status: 404, data: { error: '부서를 찾을 수 없습니다.' } };

  const deptData = deptDoc.data()!;
  const targetBranch = deptData.branch;
  const permCheck = checkDepartmentPermission(ctx.userRole, ctx.userRank, ctx.userBranch, targetBranch);
  if (!permCheck.allowed) return { status: 403, data: { error: permCheck.reason } };

  // 외래키 무결성 검증: member_uids 중 존재하지 않는 사용자가 하나라도 있으면 400 반환 및 쓰기 0회
  const memberDocs = new Map<string, any>();
  for (const uid of member_uids) {
    const userDoc = await db.collection('Users').doc(uid).get();
    if (!userDoc.exists) {
      return { status: 400, data: { error: '존재하지 않는 직원이 포함되어 있습니다.' } };
    }
    memberDocs.set(uid, userDoc);
  }

  const oldMemberUids: string[] = deptData.member_uids || [];
  const newMemberSet = new Set(member_uids);
  const addedUids = member_uids.filter((uid) => !oldMemberUids.includes(uid));
  const removedUids = oldMemberUids.filter((uid) => !newMemberSet.has(uid));

  const batch = db.batch();

  for (const addedUid of addedUids) {
    const userDoc = memberDocs.get(addedUid) || (await db.collection('Users').doc(addedUid).get());
    if (userDoc.exists) {
      const uData = userDoc.data()!;
      const existingDeptIds: string[] = Array.isArray(uData.dept_ids) ? uData.dept_ids : (uData.dept_id ? [uData.dept_id] : []);
      const nextDeptIds = Array.from(new Set([...existingDeptIds, dept_id]));
      batch.update(userDoc.ref, { dept_ids: nextDeptIds, dept_id: FieldValue.delete() });
    }
  }

  for (const removedUid of removedUids) {
    const userDoc = await db.collection('Users').doc(removedUid).get();
    if (userDoc.exists) {
      const uData = userDoc.data()!;
      const existingDeptIds: string[] = Array.isArray(uData.dept_ids) ? uData.dept_ids : (uData.dept_id ? [uData.dept_id] : []);
      const nextDeptIds = existingDeptIds.filter((id) => id !== dept_id);
      batch.update(userDoc.ref, { dept_ids: nextDeptIds, dept_id: FieldValue.delete() });
    }
  }

  batch.update(deptDocRef, { member_uids });
  await batch.commit();

  const updatedDoc = await deptDocRef.get();
  try {
    await logWORMEvent({
      company_code: ctx.company_code,
      operator_uid: ctx.authUid,
      actionType: 'ASSIGN_MEMBERS',
      targetModule: 'Departments',
      targetId: dept_id,
      changesBefore: { member_uids: oldMemberUids },
      changesAfter: { member_uids: updatedDoc.data()!.member_uids },
    });
  } catch (e) {
    console.error('[WORM] Assign members log failed:', e);
  }

  return { status: 200, data: { success: true } };
}
