export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';
import { applyEffectiveEcos } from '@/services/production/ecos/ecoService';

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
    const body = await request.json().catch(() => ({}));
    const asOfDateKst = typeof body?.asOfDate === 'string' ? body.asOfDate : undefined;

    const result = await applyEffectiveEcos(adminDb, company_code, asOfDateKst);

    return NextResponse.json({
      success: true,
      appliedEcoIds: result.appliedEcoIds,
      count: result.appliedEcoIds.length,
      skippedCount: result.skippedCount,
      message: `${result.appliedEcoIds.length}건의 ECO가 새 BOM 버전으로 반영되었습니다.`
    });
  } catch (error: unknown) {
    return apiError(error);
  }
}
