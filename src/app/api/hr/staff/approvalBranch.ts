import type { Firestore } from 'firebase-admin/firestore';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { resolveBranchRef } from '@/lib/branch/branchMaster';

export type ApplyApprovalBranchResult =
  | { ok: true }
  | { ok: false; status: 400; error: string; code: 'BRANCH_NOT_FOUND' | 'BRANCH_REQUIRED' };

export async function applyApprovalBranch(
  db: Firestore | any,
  cc: string,
  targetData: any,
  safeUpdates: any,
  approveBranchUid: unknown
): Promise<ApplyApprovalBranchResult> {
  // 1. safeUpdates.is_approved !== true 또는 targetData?.is_approved === true → ok (Firestore 읽기 0회)
  if (safeUpdates?.is_approved !== true || targetData?.is_approved === true) {
    return { ok: true };
  }

  // 2. readBranchSwitch(db, cc) false → ok, approveBranchUid 무시 (safeUpdates 변경 0)
  const isSwitchOn = await readBranchSwitch(db, cc);
  if (!isSwitchOn) {
    return { ok: true };
  }

  // 3. approveBranchUid 가 비어 있지 않은 문자열 → resolveBranchRef(db, cc, {branch_uid})
  const branchUidStr = typeof approveBranchUid === 'string' ? approveBranchUid.trim() : '';
  if (branchUidStr !== '') {
    const ref = await resolveBranchRef(db, cc, { branch_uid: branchUidStr });
    if (!ref) {
      return {
        ok: false,
        status: 400,
        code: 'BRANCH_NOT_FOUND',
        error: '존재하지 않는 지점입니다.',
      };
    }
    safeUpdates.branch_uid = ref.uid;
    safeUpdates.branch = ref.name;
    return { ok: true };
  }

  // 4. 값 없음 + targetData.branch_uid 가 비어 있지 않은 문자열 → ok
  const targetBranchUid = typeof targetData?.branch_uid === 'string' ? targetData.branch_uid.trim() : '';
  if (targetBranchUid !== '') {
    return { ok: true };
  }

  // 5. 그 외 → BRANCH_REQUIRED
  return {
    ok: false,
    status: 400,
    code: 'BRANCH_REQUIRED',
    error: '승인할 직원의 지점을 지정하세요.',
  };
}
