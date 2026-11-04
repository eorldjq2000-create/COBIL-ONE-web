import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { getVatQuarterSummary } from '@/services/finance/vat/vatSummaryService';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.status !== 200 || !auth.uid || !auth.userData?.company_code) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status !== 200 ? auth.status : 401 });
    }

    const { uid, userData } = auth;
    const cc = userData.company_code;
    const db = getAdminDb();
    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    const canView = isMasterOrAdmin || (await checkViewPermission(uid, cc, 'canViewFinance', db, userData));
    if (!canView) {
      return NextResponse.json({ error: '재무 조회 권한이 없습니다.', code: 'FORBIDDEN' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const quarterParam = searchParams.get('quarter');
    if (!quarterParam || !/^\d{4}[-_]?Q[1-4]$/i.test(quarterParam.trim())) {
      return NextResponse.json({ error: 'quarter 파라미터가 올바르지 않습니다 (예: 2026Q4).' }, { status: 400 });
    }

    const quarter = quarterParam.trim().toUpperCase();
    const summaryResult = await getVatQuarterSummary({
      db,
      company_code: cc,
      quarter,
    });

    return NextResponse.json({ success: true, ...summaryResult });
  } catch (caught: unknown) {
    return apiError(caught);
  }
}
