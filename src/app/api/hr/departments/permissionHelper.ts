import { RankWeight } from '@/constants/rankWeight';

/**
 * 지점 권한 체크 헬퍼
 * - 지점장 (RankWeight === 지점장(80)): 본인 지점만 관리 가능
 * - 이사 이상 (RankWeight >= 이사(90)) 또는 master role: 모든 지점 관리 가능
 */
export function checkDepartmentPermission(
  userRole: string | undefined,
  userRank: string | undefined,
  userBranch: string | undefined,
  targetBranch: string
): { allowed: boolean; reason?: string } {
  const isMaster = userRole === 'master';
  const weight = RankWeight[userRank as keyof typeof RankWeight] ?? 0;
  const isDirectorOrAbove = isMaster || weight >= RankWeight['이사'];
  const isBranchManager = weight === RankWeight['지점장'];

  if (isDirectorOrAbove) {
    return { allowed: true };
  }

  if (isBranchManager) {
    if (userBranch && userBranch === targetBranch) {
      return { allowed: true };
    }
    return { allowed: false, reason: '지점장은 본인 지점의 부서만 관리할 수 있습니다.' };
  }

  return { allowed: false, reason: '부서 관리 권한이 없습니다. (지점장 또는 이사 이상만 가능)' };
}
