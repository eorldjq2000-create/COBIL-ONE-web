export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';
import {
  createLedgerAllocations,
  LedgerAllocationError,
} from '@/services/finance/ledgerAllocation';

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

    const idempotencyKey = req.headers.get('Idempotency-Key') || req.headers.get('idempotency-key') || '';
    if (!idempotencyKey) {
      return NextResponse.json(
        { error: 'Idempotency-Key 헤더는 필수입니다.', code: 'IDEMPOTENCY_KEY_REQUIRED' },
        { status: 400 }
      );
    }

    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: '잘못된 요청 형식입니다.' }, { status: 400 });
    }
    const result = await createLedgerAllocations(adminDb, company_code, uid, idempotencyKey, body);
    return NextResponse.json(result);
  } catch (caught: unknown) {
    if (caught instanceof LedgerAllocationError) {
      return NextResponse.json(
        { error: caught.message, code: caught.code },
        { status: caught.status }
      );
    }
    const msg = caught instanceof Error ? caught.message : '서버 오류가 발생했습니다.';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
