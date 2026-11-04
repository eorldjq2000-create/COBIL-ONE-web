import { NextRequest, NextResponse } from 'next/server';
import { verifyUser, AppUserData } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { terminateActiveSupportSession } from '@/lib/impersonation/supportAccessService';

const NO_STORE = { 'Cache-Control': 'no-store' };

function isAuthorizedManager(user?: AppUserData): boolean {
  if (!user) return false;
  const level = typeof user.permission_level === 'number' ? user.permission_level : 0;
  return Boolean(
    user.role === 'master' ||
    user.role === 'admin' ||
    user.rank === '대표' ||
    level >= 3
  );
}

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData?.company_code) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401, headers: NO_STORE });
    }
    if (!isAuthorizedManager(auth.userData)) {
      return NextResponse.json({ error: '관리자만 지원 세션을 종료할 수 있습니다.' }, { status: 403, headers: NO_STORE });
    }

    const cc = auth.userData.company_code;
    const db = getAdminDb();
    const result = await terminateActiveSupportSession(db, cc, 'CUSTOMER');
    return NextResponse.json({ ok: true, ...result }, { headers: NO_STORE });
  } catch (error: unknown) {
    return apiError(error);
  }
}
