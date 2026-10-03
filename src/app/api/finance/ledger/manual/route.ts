export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';
import {
  processManualLedger,
  ManualLedgerError,
} from '@/services/finance/manualLedger';
import { AccountingMonthLockedError } from '@/lib/finance/monthLock';
import { StrictDateError } from '@/lib/finance/strictDate';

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
        { error: '유효한 Idempotency-Key 헤더(8~64자)가 필요합니다.', code: 'IDEMPOTENCY_KEY_REQUIRED' },
        { status: 400 }
      );
    }
    const body = await req.json().catch(() => ({}));

    const result = await processManualLedger(adminDb, company_code, uid, idempotencyKey, body);
    const status = result.idempotent ? 200 : 201;
    return NextResponse.json({ success: true, ...result }, { status });
  } catch (caught: unknown) {
    if (caught instanceof ManualLedgerError) {
      return NextResponse.json({ error: caught.message, code: caught.code }, { status: caught.status });
    }
    if (caught instanceof AccountingMonthLockedError) {
      return NextResponse.json({ error: caught.message, code: caught.code }, { status: 409 });
    }
    if (caught instanceof StrictDateError) {
      return NextResponse.json({ error: caught.message, code: caught.code }, { status: 400 });
    }
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
