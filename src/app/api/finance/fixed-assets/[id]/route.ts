import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';
import { apiError } from '@/lib/apiErrorResponse';
import { BranchForbiddenError } from '@/lib/branch/docBranch';
import { updateAsset, softDelete } from '@/services/finance/fixedAssets/fixedAssetStore';
import {
  FixedAssetConflictError,
  FixedAssetLockedError,
  FixedAssetNotFoundError,
  FixedAssetStoreError,
} from '@/services/finance/fixedAssets/fixedAssetErrors';

export const dynamic = 'force-dynamic';

export async function PATCH(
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

    const updated = await adminDb.runTransaction(async (tx: FirebaseFirestore.Transaction) => {
      return updateAsset({
        company_code,
        id,
        input: body,
        actor: authResult.userData,
        transaction: tx,
        db: adminDb,
      });
    });

    return NextResponse.json({ success: true, asset: updated });
  } catch (err: unknown) {
    if (err instanceof BranchForbiddenError) {
      return NextResponse.json({ error: '다른 지점 문서는 수정할 수 없습니다.' }, { status: 403 });
    }
    if (err instanceof FixedAssetLockedError) {
      return NextResponse.json({ error: 'LOCKED_AFTER_DEPRECIATION' }, { status: 400 });
    }
    if (err instanceof FixedAssetConflictError) {
      return NextResponse.json({ error: '수정할 수 없는 상태입니다.' }, { status: 409 });
    }
    if (err instanceof FixedAssetNotFoundError) {
      return NextResponse.json({ error: '자산을 찾을 수 없습니다.' }, { status: 404 });
    }
    if (err instanceof FixedAssetStoreError) {
      return NextResponse.json({ error: '자산 수정 중 오류가 발생했습니다.' }, { status: err.status });
    }
    return apiError(err);
  }
}

export async function DELETE(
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

    await adminDb.runTransaction(async (tx: FirebaseFirestore.Transaction) => {
      await softDelete({
        company_code,
        id,
        actor: authResult.userData,
        transaction: tx,
        db: adminDb,
      });
    });

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    if (err instanceof BranchForbiddenError) {
      return NextResponse.json({ error: '다른 지점 문서는 수정할 수 없습니다.' }, { status: 403 });
    }
    if (err instanceof FixedAssetConflictError) {
      return NextResponse.json({ error: 'USE_DISPOSAL' }, { status: 409 });
    }
    if (err instanceof FixedAssetNotFoundError) {
      return NextResponse.json({ error: '자산을 찾을 수 없습니다.' }, { status: 404 });
    }
    if (err instanceof FixedAssetStoreError) {
      return NextResponse.json({ error: '자산 삭제 중 오류가 발생했습니다.' }, { status: err.status });
    }
    return apiError(err);
  }
}
