export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';
import {
  voidLedgerAllocation,
  LedgerAllocationError,
} from '@/services/finance/ledgerAllocation';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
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

    const { id } = await params;
    if (!id || typeof id !== 'string') {
      return NextResponse.json({ error: '반제 ID가 필요합니다.' }, { status: 400 });
    }

    const body = await req.json().catch(() => ({}));
    const reason = body?.reason || '';
    if (!reason || typeof reason !== 'string' || !reason.trim()) {
      return NextResponse.json(
        { error: '해제 사유는 필수입니다.', code: 'INVALID_INPUT' },
        { status: 400 }
      );
    }

    const result = await voidLedgerAllocation(adminDb, company_code, uid, id, reason);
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
