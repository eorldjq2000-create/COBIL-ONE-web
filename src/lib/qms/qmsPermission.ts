import { NextResponse } from 'next/server';
import type { AppUserData } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkViewPermission, checkWritePermission } from '@/utils/permissions/serverPermissions';
import { RankType, RankWeight } from '@/constants/rankWeight';

export async function qmsDenied(
  uid: string,
  userData: AppUserData,
  mode: 'view' | 'write'
): Promise<NextResponse | null> {
  const company_code = userData.company_code;
  const role = userData.role;

  if (role === 'master' || role === 'admin') {
    return null;
  }

  const customPerms = (userData as Record<string, any>)['custom_permissions'] as Record<string, boolean> | undefined;

  if (mode === 'view') {
    if (customPerms?.canViewQms === true) {
      return null;
    }
    if (customPerms?.canViewQms === false) {
      return NextResponse.json({ error: '품질 권한이 없습니다.' }, { status: 403 });
    }
    const allowed = await checkViewPermission(uid, company_code, 'canViewProduction', getAdminDb(), userData);
    if (!allowed) {
      return NextResponse.json({ error: '품질 권한이 없습니다.' }, { status: 403 });
    }
    return null;
  }

  if (customPerms?.canWriteQms === true) {
    return null;
  }
  if (customPerms?.canWriteQms === false) {
    return NextResponse.json({ error: '품질 권한이 없습니다.' }, { status: 403 });
  }

  const allowed = await checkWritePermission(uid, company_code, 'canWriteProduction', getAdminDb());
  if (!allowed) {
    return NextResponse.json({ error: '품질 권한이 없습니다.' }, { status: 403 });
  }
  return null;
}

export async function isConcessionApprover(
  uid: string,
  userData: AppUserData
): Promise<boolean> {
  if (userData.role === 'master' || userData.role === 'admin') {
    return true;
  }

  const userRank = userData.rank as RankType | undefined;
  const rankWeight = userRank && RankWeight[userRank] !== undefined ? RankWeight[userRank] : 0;
  if (rankWeight < 60) {
    return false;
  }

  const denied = await qmsDenied(uid, userData, 'write');
  return denied === null;
}
