import { NextResponse } from 'next/server';
import type { AppUserData } from '@/lib/api-auth';
import { isRankAtLeast } from '@/lib/branch/rank';

export async function ehsDenied(
  _uid: string,
  userData: AppUserData,
  mode: 'view' | 'write'
): Promise<NextResponse | null> {
  const role = userData?.role;
  if (role === 'master' || role === 'admin') {
    return null;
  }

  const customPerms = (userData as Record<string, any>)?.['custom_permissions'] as
    | Record<string, boolean>
    | undefined;

  if (mode === 'view') {
    if (customPerms?.canViewEhs === true) return null;
    if (customPerms?.canViewEhs === false) {
      return NextResponse.json({ error: '환경·산업안전 조회 권한이 없습니다.' }, { status: 403 });
    }
    // Default: allow authenticated staff in company unless explicitly denied
    return null;
  }

  if (customPerms?.canWriteEhs === true) return null;
  if (customPerms?.canWriteEhs === false) {
    return NextResponse.json({ error: '환경·산업안전 수정 권한이 없습니다.' }, { status: 403 });
  }

  return null;
}

export function isExecutiveApprover(userData: AppUserData): boolean {
  if (!userData) return false;
  if (userData.role === 'master' || userData.role === 'admin') return true;

  const rank = typeof userData.rank === 'string' ? userData.rank : '';
  if (rank && (isRankAtLeast(rank, '대표') || isRankAtLeast(rank, '이사'))) {
    return true;
  }
  if (rank.includes('대표') || rank.includes('이사')) {
    return true;
  }

  const position = typeof userData.position_name === 'string' ? userData.position_name : '';
  if (position.includes('대표') || position.includes('이사') || position.includes('경영책임')) {
    return true;
  }

  return false;
}
