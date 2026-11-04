export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';
import { backfillBomRevisions } from '@/services/production/ecos/bomRevisionService';

export async function POST(request: NextRequest) {
  const authResult = await verifyUser(request);
  if (authResult.error || !authResult.userData) {
    return NextResponse.json(
      { error: authResult.error || 'Unauthorized' },
      { status: authResult.status || 401 }
    );
  }

  const company_code = authResult.userData.company_code;
  const uid = authResult.uid;
  const adminDb = getAdminDb();

  const canWrite = await checkWritePermission(uid, company_code, 'canWriteProduction', adminDb);
  if (!canWrite) {
    return NextResponse.json(
      { error: '생산/MES 쓰기 권한이 없습니다. (권한: canWriteProduction)' },
      { status: 403 }
    );
  }

  try {
    const result = await backfillBomRevisions(adminDb, company_code, uid);
    return NextResponse.json({
      success: true,
      total: result.total,
      backfilled: result.backfilled,
      skipped: result.skipped,
      message: `BOM 개정 백필 완료 (총: ${result.total}, 백필: ${result.backfilled}, 건너뜀: ${result.skipped})`
    });
  } catch (error: unknown) {
    return apiError(error);
  }
}
