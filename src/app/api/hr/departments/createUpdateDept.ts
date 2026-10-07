import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { WRITE_PERMISSION_KEYS } from '@/utils/permissions';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { checkDepartmentPermission } from './permissionHelper';
import { checkDeptAssignee } from './deptHeadGuard';
import type { UserPermissions } from '@/contexts/AuthContext';

interface AuthContext {
  authUid: string;
  company_code: string;
  userRole?: string;
  userRank?: string;
  userBranch?: string;
}

export interface DepartmentCreateBody {
  dept_name?: string; branch?: string; head_uid?: string | null; executive_uid?: string | null; allowed_modules?: string[];
}
export interface DepartmentUpdateBody {
  dept_id?: string; dept_name?: string; head_uid?: string | null; executive_uid?: string | null; allowed_modules?: string[];
}

function checkModules(modules: unknown): string | null {
  if (Array.isArray(modules)) {
    const inv = modules.find((k: string) => !WRITE_PERMISSION_KEYS.has(k as keyof UserPermissions));
    if (inv) return `유효하지 않은 허용 모듈 키입니다: ${inv}`;
  }
  return null;
}

export async function handleCreateDepartment(body: DepartmentCreateBody, ctx: AuthContext) {
  const { dept_name, branch, head_uid, executive_uid, allowed_modules } = body;
  if (!dept_name || !branch) return { status: 400, data: { error: 'dept_name and branch are required' } };

  const modErr = checkModules(allowed_modules);
  if (modErr) return { status: 400, data: { error: modErr } };

  const permCheck = checkDepartmentPermission(ctx.userRole, ctx.userRank, ctx.userBranch, branch);
  if (!permCheck.allowed) return { status: 403, data: { error: permCheck.reason } };

  const db = getAdminDb();
  const caller = { uid: ctx.authUid, role: ctx.userRole, rank: ctx.userRank };

  if (head_uid) {
    const res = await checkDeptAssignee({ adminDb: db, company_code: ctx.company_code, caller, assigneeUid: head_uid, fieldLabel: '부서장' });
    if (!res.ok) return { status: res.status, data: { error: res.error } };
  }
  if (executive_uid) {
    const res = await checkDeptAssignee({ adminDb: db, company_code: ctx.company_code, caller, assigneeUid: executive_uid, fieldLabel: '담당 임원' });
    if (!res.ok) return { status: res.status, data: { error: res.error } };
  }

  const deptsColRef = db.collection('Companies').doc(ctx.company_code).collection('Departments');
  const newDocRef = deptsColRef.doc();
  const trimmedName = dept_name.trim();
  const member_uids = head_uid ? [head_uid] : [];

  const newDeptData = {
    dept_name: trimmedName, branch,
    head_uid: head_uid || null, executive_uid: executive_uid || null,
    member_uids, allowed_modules: Array.isArray(allowed_modules) ? allowed_modules : [],
    created_by: ctx.authUid, created_at: new Date().toISOString(),
  };

  const txResult = await db.runTransaction(async (tx: any) => {
    let dupQuery: any = deptsColRef.where('dept_name', '==', trimmedName);
    if (branch) dupQuery = dupQuery.where('branch', '==', branch);
    const dupSnap = await tx.get(dupQuery);
    if (!dupSnap.empty) return { status: 409, data: { error: '같은 이름의 부서가 이미 있습니다.' } };

    let userDoc: any = null;
    let userRef: any = null;
    if (head_uid) {
      userRef = db.collection('Users').doc(head_uid);
      userDoc = await tx.get(userRef);
      if (!userDoc.exists) return { status: 400, data: { error: '부서장으로 지정한 직원을 찾을 수 없습니다.' } };
    }

    tx.set(newDocRef, newDeptData);
    if (head_uid && userDoc && userRef) {
      const uData = userDoc.data()!;
      const curDeptIds: string[] = Array.isArray(uData.dept_ids) ? uData.dept_ids : (uData.dept_id ? [uData.dept_id] : []);
      tx.update(userRef, { dept_ids: Array.from(new Set([...curDeptIds, newDocRef.id])), dept_id: FieldValue.delete() });
    }
    return { status: 200, data: { success: true, dept_id: newDocRef.id } };
  });

  if (txResult.status !== 200) return txResult;

  try {
    await logWORMEvent({
      company_code: ctx.company_code, operator_uid: ctx.authUid,
      actionType: 'CREATE', targetModule: 'Departments', targetId: newDocRef.id,
      changesBefore: null, changesAfter: newDeptData,
    });
  } catch (e) { console.error('[WORM] Create department log failed:', e); }

  return txResult;
}

export async function handleUpdateDepartment(body: DepartmentUpdateBody, ctx: AuthContext) {
  const { dept_id, dept_name, head_uid, executive_uid, allowed_modules } = body;
  if (!dept_id) return { status: 400, data: { error: 'dept_id is required' } };

  const modErr = checkModules(allowed_modules);
  if (modErr) return { status: 400, data: { error: modErr } };

  const db = getAdminDb();
  const deptDocRef = db.collection('Companies').doc(ctx.company_code).collection('Departments').doc(dept_id);
  const deptDoc = await deptDocRef.get();
  if (!deptDoc.exists) return { status: 404, data: { error: '부서를 찾을 수 없습니다.' } };

  const deptData = deptDoc.data()!;
  const permCheck = checkDepartmentPermission(ctx.userRole, ctx.userRank, ctx.userBranch, deptData.branch);
  if (!permCheck.allowed) return { status: 403, data: { error: permCheck.reason } };

  const caller = { uid: ctx.authUid, role: ctx.userRole, rank: ctx.userRank };
  if (head_uid !== undefined && head_uid !== deptData.head_uid) {
    const res = await checkDeptAssignee({ adminDb: db, company_code: ctx.company_code, caller, assigneeUid: head_uid, fieldLabel: '부서장' });
    if (!res.ok) return { status: res.status, data: { error: res.error } };
  }
  if (executive_uid !== undefined && executive_uid !== deptData.executive_uid) {
    const res = await checkDeptAssignee({ adminDb: db, company_code: ctx.company_code, caller, assigneeUid: executive_uid, fieldLabel: '담당 임원' });
    if (!res.ok) return { status: res.status, data: { error: res.error } };
  }

  if (dept_name !== undefined && dept_name.trim() !== String(deptData.dept_name ?? '').trim()) {
    const trimmedName = dept_name.trim();
    let dupQuery: any = db.collection('Companies').doc(ctx.company_code).collection('Departments').where('dept_name', '==', trimmedName);
    if (deptData.branch) dupQuery = dupQuery.where('branch', '==', deptData.branch);
    const dupSnap = await dupQuery.get();
    if (dupSnap.docs.some((doc: any) => doc.id !== dept_id)) return { status: 409, data: { error: '같은 이름의 부서가 이미 있습니다.' } };
  }

  const updateData: Record<string, any> = {};
  if (dept_name !== undefined) updateData.dept_name = dept_name.trim();
  if (head_uid !== undefined) updateData.head_uid = head_uid || null;
  if (executive_uid !== undefined) updateData.executive_uid = executive_uid || null;
  if (allowed_modules !== undefined && Array.isArray(allowed_modules)) updateData.allowed_modules = allowed_modules;

  await deptDocRef.set(updateData, { merge: true });

  if (head_uid) {
    const currentMembers: string[] = deptData.member_uids || [];
    if (!currentMembers.includes(head_uid)) await deptDocRef.set({ member_uids: [...currentMembers, head_uid] }, { merge: true });
    const userDoc = await db.collection('Users').doc(head_uid).get();
    if (userDoc.exists) {
      const uData = userDoc.data()!;
      const curDeptIds: string[] = Array.isArray(uData.dept_ids) ? uData.dept_ids : (uData.dept_id ? [uData.dept_id] : []);
      await db.collection('Users').doc(head_uid).update({ dept_ids: Array.from(new Set([...curDeptIds, dept_id])), dept_id: FieldValue.delete() });
    }
  }

  const updatedDoc = await deptDocRef.get();
  try {
    await logWORMEvent({
      company_code: ctx.company_code, operator_uid: ctx.authUid,
      actionType: 'UPDATE', targetModule: 'Departments', targetId: dept_id,
      changesBefore: deptData, changesAfter: updatedDoc.data()!,
    });
  } catch (e) { console.error('[WORM] Update department log failed:', e); }

  return { status: 200, data: { success: true } };
}

export async function handleUpdateAllowedModules(body: { dept_id?: string; allowed_modules?: string[] }, ctx: AuthContext) {
  const { dept_id, allowed_modules } = body;
  if (!dept_id || !Array.isArray(allowed_modules)) return { status: 400, data: { error: 'dept_id and allowed_modules array are required' } };

  const modErr = checkModules(allowed_modules);
  if (modErr) return { status: 400, data: { error: modErr } };

  const db = getAdminDb();
  const deptDocRef = db.collection('Companies').doc(ctx.company_code).collection('Departments').doc(dept_id);
  const deptDoc = await deptDocRef.get();
  if (!deptDoc.exists) return { status: 404, data: { error: '부서를 찾을 수 없습니다.' } };

  const deptData = deptDoc.data()!;
  const permCheck = checkDepartmentPermission(ctx.userRole, ctx.userRank, ctx.userBranch, deptData.branch);
  if (!permCheck.allowed) return { status: 403, data: { error: permCheck.reason } };

  await deptDocRef.update({ allowed_modules });
  const updatedDoc = await deptDocRef.get();

  try {
    await logWORMEvent({
      company_code: ctx.company_code, operator_uid: ctx.authUid,
      actionType: 'UPDATE_ALLOWED_MODULES', targetModule: 'Departments', targetId: dept_id,
      changesBefore: { allowed_modules: deptData.allowed_modules || [] },
      changesAfter: { allowed_modules: updatedDoc.data()!.allowed_modules },
    });
  } catch (e) { console.error('[WORM] Update allowed modules log failed:', e); }

  return { status: 200, data: { success: true } };
}
