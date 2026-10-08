import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { adminDb } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkViewPermission, checkWritePermission } from '@/utils/permissions/serverPermissions';
import { apiError } from '@/lib/apiErrorResponse';
import { createAsset, listAssets } from '@/services/finance/fixedAssets/fixedAssetStore';
import {
  FixedAssetConflictError,
  FixedAssetStoreError,
} from '@/services/finance/fixedAssets/fixedAssetErrors';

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

    const key = request.headers.get('idempotency-key');
    if (!key || typeof key !== 'string' || key.length < 8 || key.length > 64 || !/^[A-Za-z0-9_-]+$/.test(key)) {
      return NextResponse.json({ error: 'Idempotency-Key 헤더는 8~64자의 영문/숫자/-/_ 여야 합니다.' }, { status: 400 });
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

    const bodyHash = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');
    const docId = `FA_${key}`;

    const result = await adminDb.runTransaction(async (tx: FirebaseFirestore.Transaction) => {
      const assetRef = adminDb.collection('Companies').doc(company_code).collection('FixedAssets').doc(docId) as FirebaseFirestore.DocumentReference;
      const existingSnap = await tx.get(assetRef);
      if (existingSnap.exists) {
        const existing = existingSnap.data();
        if (existing?.request_hash === bodyHash) {
          return { status: 200, asset: { id: existingSnap.id, ...existing } };
        }
        throw new FixedAssetConflictError('동일한 Idempotency-Key로 다른 요청 본문이 이미 처리되었습니다.');
      }

      const asset = await createAsset({
        company_code,
        input: body,
        actor: authResult.userData,
        transaction: tx,
        db: adminDb,
        id: docId,
        request_hash: bodyHash,
      });
      return { status: 201, asset };
    });

    return NextResponse.json({ success: true, asset: result.asset }, { status: result.status });
  } catch (err: unknown) {
    if (err instanceof FixedAssetConflictError) {
      return apiError(err, '동일한 Idempotency-Key로 다른 요청 본문이 이미 처리되었습니다.', 409);
    }
    if (err instanceof FixedAssetStoreError) {
      return apiError(err, '자산 생성 중 오류가 발생했습니다.', err.status);
    }
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: '유효하지 않은 입력 데이터입니다.', details: err.issues }, { status: 400 });
    }
    return apiError(err);
  }
}

export async function GET(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.uid || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || '인증이 필요합니다.' }, { status: authResult.status || 401 });
    }

    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: '회사 정보가 없습니다.' }, { status: 400 });
    }

    const canView = await checkViewPermission(authResult.uid, company_code, 'canViewFinance', adminDb, authResult.userData);
    if (!canView) {
      return NextResponse.json({ error: '재무/회계 조회 권한이 없습니다. (권한: canViewFinance)' }, { status: 403 });
    }

    const items = await listAssets({
      company_code,
      actor: authResult.userData,
      db: adminDb,
    });

    return NextResponse.json({ success: true, items });
  } catch (err: unknown) {
    return apiError(err);
  }
}
