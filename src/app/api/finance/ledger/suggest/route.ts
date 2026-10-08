export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { suggestLedgerAllocations } from '@/services/finance/ledgerSuggest';
import type { LedgerSide } from '@/services/finance/ledgerQuery';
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

    const clientId = searchParams.get('client_id');
    if (!clientId || !clientId.trim()) {
      return NextResponse.json(
        { error: 'client_id 파라미터는 필수입니다.', code: 'CLIENT_ID_REQUIRED' },
        { status: 400 }
      );
    }

    const switchOn = await readBranchSwitch(adminDb, company_code);
    const scope = branchScope(userData, switchOn);

    const result = scope === 'ALL'
      ? await suggestLedgerAllocations(adminDb, company_code, side, clientId.trim())
      : await suggestLedgerAllocations(adminDb, company_code, side, clientId.trim(), scope);
    return NextResponse.json({ success: true, ...result });
  } catch (caught: unknown) {
    const msg = caught instanceof Error ? caught.message : '서버 오류가 발생했습니다.';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
