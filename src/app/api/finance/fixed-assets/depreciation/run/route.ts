import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';
import { apiError } from '@/lib/apiErrorResponse';
import { runMonthlyDepreciation } from '@/services/finance/fixedAssets/depreciationRun';
import { FixedAssetStoreError } from '@/services/finance/fixedAssets/fixedAssetErrors';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.uid || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || '인증이 필요합니다.' }, { status: authResult.status || 401 });
    }

    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: '회사 정보가 없습니다.' }, { status: 400 });
    }

    const callerRole = authResult.userData.role || '';
    const isMasterOrAdmin = callerRole === 'master' || callerRole === 'admin' || callerRole === '대표';
    const canWrite = isMasterOrAdmin || await checkWritePermission(authResult.uid, company_code, 'canWriteFinance', adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: '재무/회계 쓰기 권한이 없습니다. (권한: canWriteFinance)' }, { status: 403 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: '유효한 JSON 요청 본문이어야 합니다.' }, { status: 400 });
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: '요청 본문은 객체여야 합니다.' }, { status: 400 });
    }

    const raw = body as Record<string, unknown>;
    const month = raw.month;
    if (typeof month !== 'string' || !month.trim()) {
      return NextResponse.json({ error: '감가상각 대상 월(month)이 필요합니다.' }, { status: 400 });
    }

    const limit = typeof raw.limit === 'number' && Number.isSafeInteger(raw.limit) && raw.limit > 0 ? raw.limit : undefined;

    const result = await runMonthlyDepreciation({
      db: adminDb,
      cc: company_code,
      month: month.trim(),
      actor: authResult.userData,
      limit,
    });

    return NextResponse.json({ success: true, ...result });
  } catch (err: unknown) {
    if (err instanceof FixedAssetStoreError) {
      return apiError(err, '감가상각 실행 오류가 발생했습니다.', err.status);
    }
    return apiError(err);
  }
}
