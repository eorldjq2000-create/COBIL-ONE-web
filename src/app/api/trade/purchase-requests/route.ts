import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';
import {
  createPurchaseRequest,
  getPurchaseRequests,
  CreatePurchaseRequestSchema,
  RequisitionError,
} from '@/services/purchase/requisitionService';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.uid || !authResult.userData.company_code) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }
    const { uid, userData } = authResult;
    const company_code = userData.company_code;

    const idempotencyKey =
      req.headers.get('idempotency-key') ||
      req.headers.get('Idempotency-Key') ||
      req.headers.get('x-idempotency-key');
    if (!idempotencyKey || typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) {
      return NextResponse.json({ error: 'Idempotency-Key 헤더가 필요합니다.' }, { status: 400 });
    }

    const rawBody = await req.json().catch(() => ({}));
    const parseResult = CreatePurchaseRequestSchema.safeParse(rawBody);
    if (!parseResult.success) {
      return NextResponse.json(
        { error: '요청 본문이 올바르지 않습니다.', details: parseResult.error.issues },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const result = await createPurchaseRequest({
      db,
      company_code,
      idempotencyKey: idempotencyKey.trim(),
      payload: parseResult.data,
      user: userData,
      uid,
    });

    return NextResponse.json(
      {
        success: true,
        id: result.doc.id,
        pr_number: result.doc.pr_number,
        purchase_request: result.doc,
        idempotent: result.idempotent,
      },
      { status: result.idempotent ? 200 : 201 }
    );
  } catch (error: any) {
    const status = error instanceof RequisitionError ? error.status : (typeof error?.status === 'number' ? error.status : 500);
    return apiError(error, '구매요청서 생성 중 오류가 발생했습니다.', status);
  }
}

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.uid || !authResult.userData.company_code) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }
    const { uid, userData } = authResult;
    const company_code = userData.company_code;
    const db = getAdminDb();

    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    const isWarehouseManager =
      isMasterOrAdmin || (await checkWritePermission(uid, company_code, 'canManageWarehouse', db));

    const docs = await getPurchaseRequests({
      db,
      company_code,
      user: userData,
      uid,
      isWarehouseManager,
    });

    return NextResponse.json({
      success: true,
      purchase_requests: docs,
      data: docs,
    });
  } catch (error: any) {
    const status = error instanceof RequisitionError ? error.status : (typeof error?.status === 'number' ? error.status : 500);
    return apiError(error, '구매요청서 목록 조회 중 오류가 발생했습니다.', status);
  }
}
