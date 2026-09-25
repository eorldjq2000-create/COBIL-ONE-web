import type { Firestore } from 'firebase-admin/firestore';
import { DEFAULT_BUDGET_POLICY, type BudgetPolicy, type RawJournal } from '@/lib/finance/budgetControl';
import { getEffectivePermissionBreakdownBatch } from '@/utils/permissions/serverPermissions';
import { isHqBranch } from '@/lib/branch/isHqBranch';

export interface ViewScope {
  kind: 'ALL' | 'BRANCH' | 'DEPTS';
  deptIds: Set<string> | null;
  branch?: string;
  canWrite: boolean;
}

export async function loadPolicy(
  db: Firestore,
  company_code: string
): Promise<{ policy: BudgetPolicy; isDefault: boolean }> {
  const docSnap = await db.collection('Companies').doc(company_code)
    .collection('Settings').doc('budget_policy').get();

  if (!docSnap.exists) {
    return { policy: DEFAULT_BUDGET_POLICY, isDefault: true };
  }

  const data = docSnap.data() || {};
  const controlled = Array.isArray(data.controlled_accounts)
    ? data.controlled_accounts
    : DEFAULT_BUDGET_POLICY.controlled_accounts;

  const quick = data.quick_expense || {};
  return {
    policy: {
      controlled_accounts: controlled,
      quick_expense: {
        single_max: typeof quick.single_max === 'number' ? quick.single_max : DEFAULT_BUDGET_POLICY.quick_expense.single_max,
        monthly_max: typeof quick.monthly_max === 'number' ? quick.monthly_max : DEFAULT_BUDGET_POLICY.quick_expense.monthly_max,
      },
    },
    isDefault: false,
  };
}

export async function loadYearJournals(
  db: Firestore,
  company_code: string,
  year: string
): Promise<RawJournal[]> {
  const snap = await db.collection('Companies').doc(company_code)
    .collection('JournalEntries')
    .where('date', '>=', `${year}-01-01`)
    .where('date', '<=', `${year}-12-31`)
    .select('date', 'status', 'lines', 'department_id', 'branch', 'post_review', 'description', 'source', 'receipt_url', 'created_by')
    .get();

  return snap.docs.map(doc => {
    const d = doc.data();
    return {
      id: doc.id,
      date: d.date,
      status: d.status,
      department_id: d.department_id,
      branch: d.branch,
      post_review: d.post_review,
      description: d.description,
      source: d.source,
      lines: d.lines,
      receipt_url: d.receipt_url,
      created_by: d.created_by,
    };
  });
}

export async function loadDeptJournals(
  db: Firestore,
  company_code: string,
  deptId: string,
  year?: string
): Promise<RawJournal[]> {
  const snap = await db.collection('Companies').doc(company_code)
    .collection('JournalEntries')
    .where('department_id', '==', deptId)
    .select('date', 'status', 'lines', 'department_id', 'branch', 'post_review', 'description', 'source', 'receipt_url', 'created_by')
    .get();

  const all = snap.docs.map(doc => {
    const d = doc.data();
    return {
      id: doc.id,
      date: d.date,
      status: d.status,
      department_id: d.department_id,
      branch: d.branch,
      post_review: d.post_review,
      description: d.description,
      source: d.source,
      lines: d.lines,
      receipt_url: d.receipt_url,
      created_by: d.created_by,
    };
  });

  return year ? all.filter(j => j.date && j.date.startsWith(year)) : all;
}

export async function resolveViewScope(
  uid: string,
  userData: any,
  departments: Array<{ id: string; branch?: string | null; head_uid?: string | null; executive_uid?: string | null }>,
  db: Firestore,
  company_code: string
): Promise<ViewScope> {
  const breakdown = await getEffectivePermissionBreakdownBatch(
    uid,
    company_code,
    ['canViewFinance', 'canWriteFinance'],
    db
  );

  const canView = breakdown.find(b => b.moduleKey === 'canViewFinance')?.allowed ?? false;
  const canWrite = breakdown.find(b => b.moduleKey === 'canWriteFinance')?.allowed ?? false;
  const isFinance = canView || canWrite;

  if (isFinance) {
    const isHq = isHqBranch(userData?.branch) || !!userData?.custom_permissions?.canViewAllBranches;
    if (!isHq && userData?.branch) {
      const targetBranch = userData.branch.trim().toLowerCase();
      const branchDeptIds = departments
        .filter(d => d.branch && d.branch.trim().toLowerCase() === targetBranch)
        .map(d => d.id);
      return {
        kind: 'BRANCH',
        deptIds: new Set(branchDeptIds),
        branch: userData.branch,
        canWrite,
      };
    }
    return {
      kind: 'ALL',
      deptIds: null,
      canWrite,
    };
  }

  const myDeptIds = departments
    .filter(d => d.executive_uid === uid || d.head_uid === uid)
    .map(d => d.id);

  if (myDeptIds.length === 0) {
    const err = new Error('접근 권한이 없습니다');
    Object.assign(err, { statusCode: 403, code: 'FORBIDDEN' });
    throw err;
  }

  return {
    kind: 'DEPTS',
    deptIds: new Set(myDeptIds),
    canWrite: false,
  };
}
