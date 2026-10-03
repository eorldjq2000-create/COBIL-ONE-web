export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkViewPermission, checkWritePermission } from '@/utils/permissions/serverPermissions';
import {
  listCounterparties,
  createCounterparty,
  CounterpartyError,
} from '@/services/finance/counterparties';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.status !== 200 || !authResult.uid || !authResult.userData?.company_code) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status !== 200 ? authResult.status : 401 }
      );
    }
    const { uid, userData } = authResult;
    const company_code = userData.company_code;
    const adminDb = getAdminDb();

    const canView = await checkViewPermission(uid, company_code, 'canViewFinance', adminDb, userData);
    if (!canView) {
      return NextResponse.json(
        { error: '재무/회계 조회 권한이 없습니다. (권한: canViewFinance)' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const q = searchParams.get('q') || undefined;
    const cursor = searchParams.get('cursor') || undefined;
    const limitParam = searchParams.get('limit');
    const limit = limitParam ? parseInt(limitParam, 10) : undefined;

    const result = await listCounterparties(adminDb, company_code, { q, cursor, limit });
    return NextResponse.json({ success: true, ...result });
  } catch (caught: unknown) {
    if (caught instanceof CounterpartyError) {
      return NextResponse.json({ error: caught.message, code: caught.code }, { status: caught.status });
    }
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.status !== 200 || !authResult.uid || !authResult.userData?.company_code) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status !== 200 ? authResult.status : 401 }
      );
    }
    const { uid, userData } = authResult;
    const company_code = userData.company_code;
    const adminDb = getAdminDb();

    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    const canWrite = isMasterOrAdmin || (await checkWritePermission(uid, company_code, 'canWriteFinance', adminDb));
    if (!canWrite) {
      return NextResponse.json(
        { error: '재무/회계 쓰기 권한이 없습니다. (권한: canWriteFinance)' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const item = await createCounterparty(adminDb, company_code, uid, body);
    return NextResponse.json({ success: true, item }, { status: 201 });
  } catch (caught: unknown) {
    if (caught instanceof CounterpartyError) {
      return NextResponse.json({ error: caught.message, code: caught.code }, { status: caught.status });
    }
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
