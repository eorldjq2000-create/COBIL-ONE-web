import crypto from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { isRankAtLeast } from '@/lib/branch/rank';
import { ISOLATED_COLLECTIONS } from '@/lib/branch/docBranch';
import { HQ_BRANCH_UID } from '@/lib/branch/branchScope';
import { isHqBranch } from '@/lib/branch/isHqBranch';

export interface ResidualSummary {
  total: number;
  byCollection: Record<string, number>;
}

export type CompanyWideReason = 'HQ' | 'ROLE' | 'RANK' | 'ALL_BRANCHES' | 'EXTRA_BRANCHES';

export interface CompanyWideStaff {
  uid: string;
  name: string;
  rank: string;
  reasons: CompanyWideReason[];
}

export interface OrphanSummary {
  staff: number;
  branchNames: number;
}

export interface ChecklistResult {
  residual: ResidualSummary;
  companyWideStaff: CompanyWideStaff[];
  orphan: OrphanSummary;
  hqListVersion: string;
  ready: boolean;
}

export function summarizeResidual(
  counts: Record<string, { total: number; withUid: number }>
): ResidualSummary {
  let total = 0;
  const byCollection: Record<string, number> = {};

  for (const [colName, val] of Object.entries(counts)) {
    const diff = Math.max(0, (val?.total || 0) - (val?.withUid || 0));
    if (diff > 0) {
      byCollection[colName] = diff;
      total += diff;
    }
  }

  return { total, byCollection };
}

export function classifyCompanyWide(users: any[]): CompanyWideStaff[] {
  const result: CompanyWideStaff[] = [];

  for (const user of users) {
    if (!user || user.is_approved !== true || user.role === 'master') {
      continue;
    }

    const reasons: CompanyWideReason[] = [];

    const bUid = typeof user.branch_uid === 'string' ? user.branch_uid.trim() : user.branch_uid;
    if (!bUid || bUid === HQ_BRANCH_UID) {
      reasons.push('HQ');
    }
    if (user.role === 'admin') {
      reasons.push('ROLE');
    }
    if (isRankAtLeast(user.rank, '이사')) {
      reasons.push('RANK');
    }

    if (user.custom_permissions?.canViewAllBranches === true) {
      reasons.push('ALL_BRANCHES');
    }

    if (Array.isArray(user.allowed_branch_uids) && user.allowed_branch_uids.length > 0) {
      reasons.push('EXTRA_BRANCHES');
    }

    if (reasons.length > 0) {
      result.push({
        uid: String(user.uid || ''),
        name: String(user.name || user.user_name || ''),
        rank: String(user.rank || ''),
        reasons,
      });
    }
  }

  return result;
}

export function hqListVersion(list: Array<{ uid: string; reasons: string[] }>): string {
  const sorted = [...list].sort((a, b) => a.uid.localeCompare(b.uid));
  const str = sorted.map((item) => `${item.uid}:${item.reasons.join(',')}`).join('|');
  return crypto.createHash('sha256').update(str).digest('hex').slice(0, 16);
}

export function countOrphans(
  users: any[],
  hrBranches: any[] | undefined | null,
  activeBranchNames: Set<string> | string[]
): OrphanSummary {
  let staff = 0;

  for (const user of users) {
    if (!user || user.is_approved !== true) {
      continue;
    }
    const bName = typeof user.branch === 'string' ? user.branch.trim() : '';
    const bUid = typeof user.branch_uid === 'string' ? user.branch_uid.trim() : '';
    const isHqAlias = isHqBranch(bName);
    if (bName !== '' && !isHqAlias && !bUid) {
      staff++;
    }
  }

  const activeSet = activeBranchNames instanceof Set ? activeBranchNames : new Set(activeBranchNames);
  let missingBranchNames = 0;

  if (Array.isArray(hrBranches)) {
    const seen = new Set<string>();
    for (const raw of hrBranches) {
      if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (trimmed && !seen.has(trimmed)) {
          seen.add(trimmed);
          if (!activeSet.has(trimmed)) {
            missingBranchNames++;
          }
        }
      }
    }
  }

  return { staff, branchNames: missingBranchNames };
}

export async function collectChecklist(
  db: Firestore | any,
  cc: string
): Promise<ChecklistResult> {
  const companyRef = db.collection('Companies').doc(cc);

  const countPromises = ISOLATED_COLLECTIONS.map(async (colName) => {
    const colRef = companyRef.collection(colName);
    const [totalSnap, withUidSnap] = await Promise.all([
      colRef.count().get(),
      colRef.where('branch_uid', '>', '').count().get(),
    ]);
    return {
      colName,
      total: totalSnap.data().count,
      withUid: withUidSnap.data().count,
    };
  });

  const [countsResult, usersSnap, hrSnap, branchesSnap] = await Promise.all([
    Promise.all(countPromises),
    db.collection('Users').where('company_code', '==', cc).get(),
    companyRef.collection('Settings').doc('HR').get(),
    companyRef.collection('Branches').get(),
  ]);

  const countsMap: Record<string, { total: number; withUid: number }> = {};
  for (const item of countsResult) {
    countsMap[item.colName] = { total: item.total, withUid: item.withUid };
  }
  const residual = summarizeResidual(countsMap);

  const users = usersSnap.docs.map((d: any) => ({ uid: d.id, ...d.data() }));
  const companyWideStaff = classifyCompanyWide(users);
  const version = hqListVersion(companyWideStaff);

  const hrData = hrSnap.exists ? hrSnap.data() : null;
  const hrBranches = Array.isArray(hrData?.branches) ? hrData.branches : [];

  const activeBranchNames = new Set<string>();
  branchesSnap.docs.forEach((doc: any) => {
    const d = doc.data();
    if (d?.status !== 'DELETED' && typeof d?.name === 'string') {
      const trimmed = d.name.trim();
      if (trimmed) activeBranchNames.add(trimmed);
    }
  });

  const orphan = countOrphans(users, hrBranches, activeBranchNames);
  const ready = residual.total === 0 && orphan.staff === 0 && orphan.branchNames === 0;

  return {
    residual,
    companyWideStaff,
    orphan,
    hqListVersion: version,
    ready,
  };
}
