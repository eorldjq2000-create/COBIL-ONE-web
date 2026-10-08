export type ApprovalMode = 'plain' | 'pickBranch';

export interface UserLikeForApproval {
  uid?: string;
  is_approved?: boolean;
  branch_uid?: string | null;
}

export interface BranchItem {
  uid: string;
  name: string;
}

export interface BranchOption {
  uid: string;
  label: string;
}

/**
 * 승인 모드 판정
 * - switchOn이 false인 경우: plain
 * - 이미 승인된 직원(승인 취소 액션): plain
 * - user.branch_uid가 비어 있지 않은 문자열인 경우: plain
 * - 그 외(지점 격리 켜짐 + 미승인 직원 + branch_uid 없음/빈값): pickBranch
 */
export function approvalMode(
  user: UserLikeForApproval | null | undefined,
  switchOn: boolean
): ApprovalMode {
  if (!switchOn) return 'plain';
  if (user?.is_approved === true) return 'plain';
  if (typeof user?.branch_uid === 'string' && user.branch_uid.trim().length > 0) {
    return 'plain';
  }
  return 'pickBranch';
}

/**
 * 지점 옵션 목록 구성
 * - 본사({ uid: 'HQ', label: '본사' })가 항상 맨 앞
 * - branchList는 이름순 정렬
 * - 중복 uid 제거
 */
export function branchOptions(
  branchList: BranchItem[] | null | undefined
): BranchOption[] {
  const result: BranchOption[] = [{ uid: 'HQ', label: '본사' }];
  const seen = new Set<string>(['HQ']);

  const list = Array.isArray(branchList) ? branchList : [];
  const sorted = [...list].sort((a, b) => {
    const nameA = a?.name ?? '';
    const nameB = b?.name ?? '';
    return nameA.localeCompare(nameB, 'ko');
  });

  for (const b of sorted) {
    if (b && typeof b.uid === 'string' && b.uid.trim() && !seen.has(b.uid)) {
      seen.add(b.uid);
      result.push({
        uid: b.uid,
        label: b.name ?? b.uid,
      });
    }
  }

  return result;
}

/**
 * 지점 지정 승인 API 요청 본문
 */
export function approveBody(
  user: { uid: string },
  branchUid: string
) {
  return {
    targetUid: user.uid,
    updates: { is_approved: true },
    approveBranchUid: branchUid,
  };
}
