import { NextResponse } from 'next/server';
import type { AppUserData } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkViewPermission, checkWritePermission } from '@/utils/permissions/serverPermissions';

// 권한표에 품질 전용 키가 없어 생산(MES) 키로 판정 — lots/holds/route.ts 와 같은 기준
export async function qmsDenied(
  uid: string,
  userData: AppUserData,
  mode: 'view' | 'write'
): Promise<NextResponse | null> {
  const company_code = userData.company_code;
  const role = userData.role;

  if (mode === 'view') {
    const allowed = await checkViewPermission(uid, company_code, 'canViewProduction', getAdminDb(), userData);
    if (!allowed) {
      return NextResponse.json({ error: '품질 권한이 없습니다.' }, { status: 403 });
    }
    return null;
  }

  if (role === 'master' || role === 'admin') {
    return null;
  }

  const allowed = await checkWritePermission(uid, company_code, 'canWriteProduction', getAdminDb());
  if (!allowed) {
    return NextResponse.json({ error: '품질 권한이 없습니다.' }, { status: 403 });
  }
  return null;
}
