import { isRankAtLeast } from './rank';

export const HQ_BRANCH_UID = 'HQ';
export const COMMON_BRANCH = '공통';

/**
 * 지점 필드 값을 정규화한다.
 * 'common'·'공용'·'공통' → '공통', 빈값/공백/비문자열 → null, 그 외 trim.
 */
export function normalizeBranchValue(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const trimmed = v.trim();
  if (trimmed === '') return null;
  const lower = trimmed.toLowerCase();
  if (lower === 'common' || trimmed === '공용' || trimmed === '공통') {
    return COMMON_BRANCH;
  }
  return trimmed;
}

export interface BranchUser {
  role?: string | null;
  rank?: unknown;
  branch_uid?: unknown;
  allowed_branch_uids?: unknown;
  custom_permissions?: { canViewAllBranches?: unknown } | null;
}

/**
 * 전사(Company-Wide) 조회 권한 여부를 판정한다 (설계 §5 순서).
 * - role master|admin
 * - rank 이사 이상 (isRankAtLeast)
 * - custom_permissions.canViewAllBranches === true (엄격한 boolean 검사)
 * - branch_uid 없음 / null / 빈 문자열 / 'HQ' (본사 소속 = 전사)
 */
export function isCompanyWide(user: BranchUser): boolean {
  if (!user) return false;
  if (user.role === 'master' || user.role === 'admin') return true;
  if (isRankAtLeast(user.rank, '이사')) return true;
  if (user.custom_permissions?.canViewAllBranches === true) return true;

  const branchUid = user.branch_uid;
  if (branchUid === undefined || branchUid === null) return true;
  if (typeof branchUid === 'string') {
    const trimmed = branchUid.trim();
    if (trimmed === '' || trimmed === HQ_BRANCH_UID) return true;
  }

  return false;
}

/**
 * 사용자가 열람 가능한 지점 UID 목록을 반환한다.
 * [branch_uid] + allowed_branch_uids(문자열만, null/중복 제거) + '공통'
 */
export function allowedBranchUids(user: BranchUser): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  const append = (raw: unknown) => {
    if (typeof raw !== 'string') return;
    const trimmed = raw.trim();
    if (trimmed !== '' && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  };

  append(user?.branch_uid);

  if (Array.isArray(user?.allowed_branch_uids)) {
    for (const item of user.allowed_branch_uids) {
      append(item);
    }
  }

  append(COMMON_BRANCH);

  return result;
}

/**
 * 특정 문서에 대한 열람 허용 여부를 판정한다 (설계 §5 순서).
 * 1. isCompanyWide → true
 * 2. !switchOn → true
 * 3. doc.branch_uid 가 allowedBranchUids 에 포함 → true
 * 4. participant_uids 가 배열이고 uid 포함 → true
 * 5. 그 외 false (branch_uid 없는 문서도 false = fail-closed)
 */
export function canSeeDoc(
  user: BranchUser,
  switchOn: boolean,
  doc: { branch_uid?: unknown; participant_uids?: unknown },
  uid: string
): boolean {
  // 1 isCompanyWide → true
  if (isCompanyWide(user)) return true;

  // 2 !switchOn → true
  if (!switchOn) return true;

  // 3 doc.branch_uid 가 allowedBranchUids 에 포함 → true
  const docBranch = normalizeBranchValue(doc?.branch_uid);
  if (docBranch !== null) {
    const allowed = allowedBranchUids(user);
    if (allowed.includes(docBranch)) return true;
  }

  // 4 participant_uids 가 배열이고 uid 포함 → true
  if (
    typeof uid === 'string' &&
    uid !== '' &&
    Array.isArray(doc?.participant_uids) &&
    doc.participant_uids.includes(uid)
  ) {
    return true;
  }

  // 5 그 외 false (fail-closed)
  return false;
}

/**
 * 사용자 및 스위치 상태에 따른 조회 범위를 반환한다.
 * 전사 또는 스위치 off → 'ALL', 그 외 → allowedBranchUids
 */
export function branchScope(user: BranchUser, switchOn: boolean): 'ALL' | string[] {
  if (isCompanyWide(user) || !switchOn) {
    return 'ALL';
  }
  return allowedBranchUids(user);
}
