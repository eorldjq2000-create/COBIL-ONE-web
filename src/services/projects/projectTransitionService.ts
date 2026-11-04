import { toKstDateString, toKstDateTimeString } from '@/lib/kst';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { assertMonthOpen } from '@/lib/finance/monthLock';
import type { AppUserData } from '@/lib/api-auth';
import type { Project, ProjectHistoryEntry } from '@/lib/projects/projectTypes';
import { validateProjectTransition } from '@/lib/projects/projectStatus';
import type { TransitionStatusInput, UpdateMilestoneInput } from '@/lib/projects/projectSchema';
import { logProjectAudit } from './projectAudit';

export async function transitionProjectStatus(params: {
  adminDb: FirebaseFirestore.Firestore;
  company_code: string;
  userData: AppUserData;
  input: TransitionStatusInput;
}): Promise<Project> {
  const { adminDb, company_code, userData, input } = params;
  const pRef = adminDb.collection('Companies').doc(company_code).collection('Projects').doc(input.project_id);
  const switchOn = await readBranchSwitch(adminDb, company_code);
  const nowStr = toKstDateTimeString(new Date());

  // 회계 영향 상태 전이 시 월 마감 잠금 검사
  if (input.target_status === 'COMPLETED') {
    await assertMonthOpen(adminDb, company_code, toKstDateString(new Date()));
  }

  return adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(pRef);
    if (!snap.exists) throw new Error('프로젝트를 찾을 수 없습니다.');
    const cur = snap.data() as Project;

    if (!canSeeDoc(userData, switchOn, cur, userData.uid)) {
      throw new Error('다른 지점의 프로젝트 상태는 변경할 수 없습니다.');
    }

    const validation = validateProjectTransition(cur.status, input.target_status);
    if (!validation.ok) throw new Error(validation.reason || '상태 전이가 허용되지 않습니다.');

    const newHistory: ProjectHistoryEntry = {
      timestamp: nowStr,
      operator_uid: userData.uid,
      action: 'STATUS_CHANGED',
      from_status: cur.status,
      to_status: input.target_status,
      note: input.note || `상태 변경: ${cur.status} -> ${input.target_status}`,
    };

    const updatedData = {
      status: input.target_status,
      updated_at: nowStr,
      history: [...(cur.history || []), newHistory],
    };

    tx.update(pRef, updatedData);
    await logProjectAudit(
      { adminDb, company_code, userData, action: 'STATUS_CHANGE', documentId: input.project_id, description: `상태 변경: ${cur.status} ➡️ ${input.target_status}` },
      tx
    );

    return { ...cur, ...updatedData };
  });
}

export async function updateMilestone(params: {
  adminDb: FirebaseFirestore.Firestore;
  company_code: string;
  userData: AppUserData;
  input: UpdateMilestoneInput;
}): Promise<Project> {
  const { adminDb, company_code, userData, input } = params;
  const pRef = adminDb.collection('Companies').doc(company_code).collection('Projects').doc(input.project_id);
  const switchOn = await readBranchSwitch(adminDb, company_code);
  const nowStr = toKstDateTimeString(new Date());

  return adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(pRef);
    if (!snap.exists) throw new Error('프로젝트를 찾을 수 없습니다.');
    const cur = snap.data() as Project;

    if (!canSeeDoc(userData, switchOn, cur, userData.uid)) {
      throw new Error('다른 지점의 마일스톤은 변경할 수 없습니다.');
    }

    const ms = (cur.milestones || []).map((m) => {
      if (m.id === input.milestone_id) {
        return {
          ...m,
          completed: input.completed,
          completed_at: input.completed ? nowStr : null,
        };
      }
      return m;
    });

    const newHistory: ProjectHistoryEntry = {
      timestamp: nowStr,
      operator_uid: userData.uid,
      action: 'MILESTONE_UPDATED',
      note: `마일스톤(${input.milestone_id}) 완료 상태 변경: ${input.completed ? '완료' : '미완료'}`,
    };

    const updatedData = {
      milestones: ms,
      updated_at: nowStr,
      history: [...(cur.history || []), newHistory],
    };

    tx.update(pRef, updatedData);
    await logProjectAudit(
      { adminDb, company_code, userData, action: 'MILESTONE_UPDATE', documentId: input.project_id, description: `마일스톤 상태 갱신` },
      tx
    );

    return { ...cur, ...updatedData };
  });
}
