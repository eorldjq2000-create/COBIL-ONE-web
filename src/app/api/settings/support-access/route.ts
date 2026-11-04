import { NextRequest, NextResponse } from 'next/server';
import { verifyUser, AppUserData } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkRateLimit } from '@/lib/rateLimit';
import { apiError } from '@/lib/apiErrorResponse';
import {
  issueSupportGrant,
  getActiveSupportAccess,
  revokeSupportGrant,
} from '@/lib/impersonation/supportAccessService';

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

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData?.company_code) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401, headers: NO_STORE });
    }

    const cc = auth.userData.company_code;
    const db = getAdminDb();
    const data = await getActiveSupportAccess(db, cc);
    return NextResponse.json(data, { headers: NO_STORE });
  } catch (error: unknown) {
    return apiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData?.company_code) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401, headers: NO_STORE });
    }
    if (!isAuthorizedManager(auth.userData)) {
      return NextResponse.json({ error: '관리자만 지원팀 열람 코드를 발급할 수 있습니다.' }, { status: 403, headers: NO_STORE });
    }

    const cc = auth.userData.company_code;
    const rate = await checkRateLimit(`support_grant:${cc}`, 10, 300);
    if (!rate.success) {
      return NextResponse.json({ error: 'RATE_LIMITED' }, { status: 429, headers: NO_STORE });
    }

    let maxMinutes = 30;
    try {
      const body = await req.json();
      if (body?.max_minutes) maxMinutes = Number(body.max_minutes);
    } catch { /* default */ }

    const db = getAdminDb();
    const grant = await issueSupportGrant(db, cc, auth.uid, maxMinutes);
    return NextResponse.json({ ok: true, grant }, { status: 201, headers: NO_STORE });
  } catch (error: unknown) {
    return apiError(error);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData?.company_code) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401, headers: NO_STORE });
    }
    if (!isAuthorizedManager(auth.userData)) {
      return NextResponse.json({ error: '관리자만 지원팀 열람 코드를 취소할 수 있습니다.' }, { status: 403, headers: NO_STORE });
    }

    const cc = auth.userData.company_code;
    const db = getAdminDb();
    const result = await revokeSupportGrant(db, cc, auth.uid);
    return NextResponse.json({ ok: true, ...result }, { headers: NO_STORE });
  } catch (error: unknown) {
    return apiError(error);
  }
}
