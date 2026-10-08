export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import {
  queryLedgerSummary,
  queryLedgerDetail,
  LedgerQueryError,
  type LedgerSide,
} from '@/services/finance/ledgerQuery';
import { branchScope } from '@/lib/branch/branchScope';
import { readBranchSwitch } from '@/lib/branch/serverScope';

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
    const sideParam = searchParams.get('side');
    if (sideParam !== 'AR' && sideParam !== 'AP') {
      return NextResponse.json(
        { error: 'side 파라미터는 AR 또는 AP 여야 합니다.', code: 'INVALID_SIDE' },
        { status: 400 }
      );
    }
    const side: LedgerSide = sideParam;

    const limitParam = searchParams.get('limit');
    let limit: number | undefined = undefined;
    if (limitParam !== null) {
      const parsed = Number(limitParam);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 500) {
        return NextResponse.json(
          { error: 'limit 파라미터는 1~500 사이의 정수여야 합니다.', code: 'INVALID_LIMIT' },
          { status: 400 }
        );
      }
      limit = parsed;
    }

    const switchOn = await readBranchSwitch(adminDb, company_code);
    const scope = branchScope(userData, switchOn);

    const clientId = searchParams.get('client_id');
    if (clientId) {
      const cursor = searchParams.get('cursor') || undefined;
      const detail = scope === 'ALL'
        ? await queryLedgerDetail(adminDb, company_code, side, clientId, { cursor, limit })
        : await queryLedgerDetail(adminDb, company_code, side, clientId, { cursor, limit, scope });
      return NextResponse.json({ success: true, ...detail });
    }

    const summary = scope === 'ALL'
      ? await queryLedgerSummary(adminDb, company_code, side)
      : await queryLedgerSummary(adminDb, company_code, side, scope);
    return NextResponse.json({ success: true, side, summary });
  } catch (caught: unknown) {
    if (caught instanceof LedgerQueryError) {
      return NextResponse.json({ error: caught.message, code: caught.code }, { status: caught.status });
    }
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
