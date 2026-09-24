export interface UserProfileLike {
  role?: string | null;
  permission_level?: number | null;
  rank?: string | null;
  [key: string]: any;
}

export const RANK_PERMISSION_LEVELS: Record<string, number> = {
  대표: 99,
  이사: 9,
  지점장: 8,
  부장: 7,
  팀장: 6,
  차장: 5,
  과장: 4,
  대리: 3,
  주임: 2,
  사원: 1,
};

/**
 * firestore.rules 의 getPermissionLevel() 과 동일한 직급/권한 매핑 판정 순수 함수
 */
export function getPermissionLevel(profile?: UserProfileLike | null): number {
  if (!profile) return 1;

  if (profile.role === 'master') {
    return 99;
  }

  if (profile.permission_level != null && typeof profile.permission_level === 'number') {
    return profile.permission_level;
  }

  if (profile.rank && typeof profile.rank === 'string') {
    const trimmedRank = profile.rank.trim();
    if (trimmedRank in RANK_PERMISSION_LEVELS) {
      return RANK_PERMISSION_LEVELS[trimmedRank];
    }
  }

  return 1;
}

/**
 * firestore.rules 의 canWriteNotice() 와 동일한 공지 작성 권한 판정 순수 함수
 * getPermissionLevel() >= 6 이거나 master, manager, director, ceo role 허용
 */
export function canWriteNotice(profile?: UserProfileLike | null): boolean {
  if (!profile) return false;

  const level = getPermissionLevel(profile);
  if (level >= 6) return true;

  const role = profile.role;
  return (
    role === 'master' ||
    role === 'manager' ||
    role === 'director' ||
    role === 'ceo'
  );
}

/**
 * 전체공지 작성 권한 판정 (규칙과 동일하게 레벨 6 이상)
 */
export function canPostCompanyWideNotice(profile?: UserProfileLike | null): boolean {
  if (!profile) return false;
  return canWriteNotice(profile) && getPermissionLevel(profile) >= 6;
}

/**
 * 팀장급(가중치 6 이상) 또는 master 여부 판정
 */
export function isLeaderOrMaster(profile?: UserProfileLike | null): boolean {
  if (!profile) return false;
  if (profile.role === 'master' || profile.role === 'admin') return true;
  return getPermissionLevel(profile) >= 6;
}
