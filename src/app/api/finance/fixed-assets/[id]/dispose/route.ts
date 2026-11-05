import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';
import { apiError } from '@/lib/apiErrorResponse';
import { BranchForbiddenError } from '@/lib/branch/docBranch';
import { AccountingMonthLockedError } from '@/lib/finance/monthLock';
import { disposeAsset } from '@/services/finance/fixedAssets/disposal';
import {
  FixedAssetConflictError,
  FixedAssetNotFoundError,
  FixedAssetStoreError,
} from '@/services/finance/fixedAssets/fixedAssetErrors';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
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

    const { id } = await params;
    if (!id || typeof id !== 'string') {
      return NextResponse.json({ error: '자산 ID가 필요합니다.' }, { status: 400 });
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
    const date = raw.date;
    if (typeof date !== 'string' || !date.trim()) {
      return NextResponse.json({ error: '처분일자(date)가 필요합니다.' }, { status: 400 });
    }

    const proceeds = raw.proceeds;
    if (typeof proceeds !== 'number' || !Number.isSafeInteger(proceeds) || proceeds < 0) {
      return NextResponse.json({ error: '처분대금(proceeds)은 0 이상의 정수여야 합니다.' }, { status: 400 });
    }

    const memo = typeof raw.memo === 'string' ? raw.memo.trim() : raw.memo === null ? null : undefined;

    const result = await disposeAsset({
      db: adminDb,
      company_code,
      id,
      date: date.trim(),
      proceeds,
      memo,
      actor: authResult.userData,
    });

    return NextResponse.json({ success: true, ...result }, { status: result.status });
  } catch (err: unknown) {
    if (err instanceof FixedAssetNotFoundError) {
      return apiError(err, '자산을 찾을 수 없습니다.', 404);
    }
    if (err instanceof FixedAssetConflictError) {
      return apiError(err, '자산 처분 충돌이 발생했습니다.', err.status || 409);
    }
    if (err instanceof AccountingMonthLockedError) {
      return apiError(err, '회계 마감된 달입니다.', 409);
    }
    if (err instanceof BranchForbiddenError) {
      return apiError(err, '지점 접근 권한이 없습니다.', 403);
    }
    if (err instanceof FixedAssetStoreError) {
      return apiError(err, '자산 처분 검증에 실패했습니다.', err.status);
    }
    return apiError(err);
  }
}
