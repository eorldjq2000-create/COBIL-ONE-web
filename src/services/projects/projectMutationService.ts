import { toKstDateTimeString } from '@/lib/kst';
import { docBranchUid } from '@/lib/branch/docBranch';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import type { AppUserData } from '@/lib/api-auth';
import type { Project, ProjectHistoryEntry, ProjectMilestone } from '@/lib/projects/projectTypes';
import type { CreateProjectInput, UpdateProjectInput } from '@/lib/projects/projectSchema';
import { generateNextProjectCode } from './projectCodeGenerator';
import { logProjectAudit } from './projectAudit';

export async function createProject(params: {
  adminDb: FirebaseFirestore.Firestore;
  company_code: string;
  userData: AppUserData;
  input: CreateProjectInput;
}): Promise<Project> {
  const { adminDb, company_code, userData, input } = params;
  const nowStr = toKstDateTimeString(new Date());
  const projectCode = input.project_code || (await generateNextProjectCode(adminDb, company_code));
  const branchUid = docBranchUid({ actor: userData });

  const pCol = adminDb.collection('Companies').doc(company_code).collection('Projects');
  const docRef = pCol.doc();

  const milestones: ProjectMilestone[] = (input.milestones || []).map((m, idx) => ({
    id: m.id || `ms_${Date.now()}_${idx}`,
    name: m.name,
    target_date: m.target_date,
    completed: Boolean(m.completed),
    completed_at: m.completed ? nowStr : null,
  }));

  const initialHistory: ProjectHistoryEntry[] = [
    {
      timestamp: nowStr,
      operator_uid: userData.uid,
      action: 'PROJECT_CREATED',
      to_status: 'PLANNING',
      note: '프로젝트 생성',
    },
  ];

  const projectData: Project = {
    id: docRef.id,
    project_code: projectCode,
    project_name: input.project_name,
    client_id: input.client_id,
    client_name: input.client_name,
    start: input.start,
    end: input.end,
    budget: input.budget || 0,
    order_ids: input.order_ids || [],
    milestones,
    status: 'PLANNING',
    branch_uid: branchUid,
    created_by: userData.uid,
    created_at: nowStr,
    updated_at: nowStr,
    history: initialHistory,
  };

  await docRef.set(projectData);
  await logProjectAudit({
    adminDb,
    company_code,
    userData,
    action: 'CREATE',
    documentId: docRef.id,
    description: `프로젝트 생성 (${projectCode} ${input.project_name})`,
    afterData: projectData,
  });

  return projectData;
}

export async function updateProject(params: {
  adminDb: FirebaseFirestore.Firestore;
  company_code: string;
  userData: AppUserData;
  input: UpdateProjectInput;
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
      throw new Error('다른 지점의 프로젝트는 수정할 수 없습니다.');
    }
    if (cur.status === 'COMPLETED' || cur.status === 'CANCELLED') {
      throw new Error('종료되거나 취소된 프로젝트는 수정할 수 없습니다.');
    }

    const updatedHistory: ProjectHistoryEntry[] = [
      ...(cur.history || []),
      { timestamp: nowStr, operator_uid: userData.uid, action: 'PROJECT_UPDATED', note: '프로젝트 정보 수정' },
    ];

    const updatedData: Partial<Project> = {
      ...(input.project_name ? { project_name: input.project_name } : {}),
      ...(input.client_id ? { client_id: input.client_id } : {}),
      ...(input.client_name ? { client_name: input.client_name } : {}),
      ...(input.start ? { start: input.start } : {}),
      ...(input.end ? { end: input.end } : {}),
      ...(typeof input.budget === 'number' ? { budget: input.budget } : {}),
      ...(Array.isArray(input.order_ids) ? { order_ids: input.order_ids } : {}),
      updated_at: nowStr,
      history: updatedHistory,
    };

    tx.update(pRef, updatedData);
    await logProjectAudit(
      { adminDb, company_code, userData, action: 'UPDATE', documentId: input.project_id, description: `프로젝트 수정 (${cur.project_code})` },
      tx
    );

    return { ...cur, ...updatedData };
  });
}
