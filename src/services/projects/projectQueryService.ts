import { canSeeDoc, branchScope } from '@/lib/branch/branchScope';
import { readBranchSwitch, scopeAdminQuery, applyBranchesParam } from '@/lib/branch/serverScope';
import type { AppUserData } from '@/lib/api-auth';
import type { Project, ProjectDeadlineStatus, ProjectProfitability } from '@/lib/projects/projectTypes';
import { calculateProjectProfitability } from '@/lib/projects/projectProfitability';
import { checkProjectDeadlines } from '@/lib/projects/projectDeadline';

export interface ProjectDetailsResult {
  project: Project;
  profitability: ProjectProfitability;
  deadlines: ProjectDeadlineStatus;
  timesheets: Array<{ id: string; [key: string]: unknown }>;
  orders: Array<{ id: string; [key: string]: unknown }>;
}

export async function getProjectWithDetails(params: {
  adminDb: FirebaseFirestore.Firestore;
  company_code: string;
  userData: AppUserData;
  projectId: string;
}): Promise<ProjectDetailsResult> {
  const { adminDb, company_code, userData, projectId } = params;
  const pRef = adminDb.collection('Companies').doc(company_code).collection('Projects').doc(projectId);
  const switchOn = await readBranchSwitch(adminDb, company_code);

  const snap = await pRef.get();
  if (!snap.exists) throw new Error('프로젝트를 찾을 수 없습니다.');
  const project = { id: snap.id, ...snap.data() } as Project;

  if (!canSeeDoc(userData, switchOn, project, userData.uid)) {
    throw new Error('열람 권한이 없는 지점의 프로젝트입니다.');
  }

  // 1. 공수 timesheets 조회
  const tSnap = await adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('Timesheets')
    .where('project_id', '==', projectId)
    .get();
  const timesheets: Array<{ id: string; [key: string]: unknown }> = tSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  // 2. 직접비 전표 JournalEntries 조회
  const jSnap = await adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('JournalEntries')
    .where('project_id', '==', projectId)
    .get();
  const journalEntries = jSnap.docs.map((d) => d.data());

  // 3. 수주 SalesOrders 조회
  const orderIds = project.order_ids || [];
  let orders: Array<{ id: string; [key: string]: unknown }> = [];
  if (orderIds.length > 0) {
    const oChunks: string[][] = [];
    for (let i = 0; i < orderIds.length; i += 10) {
      oChunks.push(orderIds.slice(i, i + 10));
    }
    const oSnaps = await Promise.all(
      oChunks.map((chunk) =>
        adminDb
          .collection('Companies')
          .doc(company_code)
          .collection('SalesOrders')
          .where('__name__', 'in', chunk)
          .get()
      )
    );
    orders = oSnaps.flatMap((s) => s.docs.map((d) => ({ id: d.id, ...d.data() })));
  }

  const profitability = calculateProjectProfitability({
    budget: project.budget,
    orders: orders.map((o) => ({ total_amount: Number(o.total_amount || o.amount || 0) })),
    timesheets: timesheets.map((t) => ({ actual_hours: Number(t.actual_hours || 0), hourly_rate: Number(t.hourly_rate || 50000) })),
    journalEntries: journalEntries.map((j) => ({ amount: Number(j.amount || j.debit || 0) })),
  });

  const deadlines = checkProjectDeadlines({
    end: project.end,
    milestones: project.milestones,
    status: project.status,
  });

  return { project, profitability, deadlines, timesheets, orders };
}

export async function listProjects(params: {
  adminDb: FirebaseFirestore.Firestore;
  company_code: string;
  userData: AppUserData;
  queryOptions?: { status?: string; search?: string; client_id?: string; branches?: string };
}): Promise<Project[]> {
  const { adminDb, company_code, userData, queryOptions = {} } = params;
  const switchOn = await readBranchSwitch(adminDb, company_code);
  const baseScope = branchScope(userData, switchOn);
  const scope = applyBranchesParam(baseScope, queryOptions.branches);

  const pCol = adminDb.collection('Companies').doc(company_code).collection('Projects');
  let q: FirebaseFirestore.Query = scopeAdminQuery(pCol, scope);

  if (queryOptions.status) {
    q = q.where('status', '==', queryOptions.status);
  }
  if (queryOptions.client_id) {
    q = q.where('client_id', '==', queryOptions.client_id);
  }

  const snap = await q.get();
  let list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Project));

  if (queryOptions.search && queryOptions.search.trim()) {
    const term = queryOptions.search.trim().toLowerCase();
    list = list.filter(
      (p) =>
        (p.project_name && p.project_name.toLowerCase().includes(term)) ||
        (p.project_code && p.project_code.toLowerCase().includes(term)) ||
        (p.client_name && p.client_name.toLowerCase().includes(term))
    );
  }

  list.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  return list;
}
