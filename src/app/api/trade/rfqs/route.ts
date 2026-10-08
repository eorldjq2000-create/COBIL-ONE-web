import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';
import {
  createRfq,
  listRfqs,
  RfqError,
} from '@/services/purchase/rfqService';
import { CreateRfqInputSchema } from '@/lib/purchase/rfq.schema';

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
    const db = getAdminDb();

    const callerRole = userData.role as string | undefined;
    const isMasterOrAdmin = callerRole === 'master' || callerRole === 'admin' || callerRole === '대표';
    if (!isMasterOrAdmin) {
      const hasPerm = await checkWritePermission(uid, company_code, 'canManageWarehouse', db);
      if (!hasPerm) {
        return NextResponse.json({ error: '권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
      }
    }

    const idempotencyKey =
      req.headers.get('idempotency-key') ||
      req.headers.get('Idempotency-Key') ||
      req.headers.get('x-idempotency-key');
    if (!idempotencyKey || typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) {
      return NextResponse.json({ error: 'Idempotency-Key 헤더가 필요합니다.' }, { status: 400 });
    }

    const rawBody = await req.json().catch(() => ({}));
    const parseResult = CreateRfqInputSchema.safeParse(rawBody);
    if (!parseResult.success) {
      return NextResponse.json(
        { error: '요청 본문이 올바르지 않습니다.', details: parseResult.error.issues },
        { status: 400 }
      );
    }

    const result = await createRfq({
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
        id: result.rfq.id,
        rfq_number: result.rfq.rfq_number,
        rfq: result.rfq,
        idempotent: result.idempotent,
      },
      { status: result.idempotent ? 200 : 201 }
    );
  } catch (error: any) {
    const status = error instanceof RfqError ? error.status : (typeof error?.status === 'number' ? error.status : 500);
    return apiError(error, 'RFQ 생성 중 오류가 발생했습니다.', status);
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

    const callerRole = userData.role as string | undefined;
    const isMasterOrAdmin = callerRole === 'master' || callerRole === 'admin' || callerRole === '대표';
    if (!isMasterOrAdmin) {
      const hasPerm = await checkWritePermission(uid, company_code, 'canManageWarehouse', db);
      if (!hasPerm) {
        return NextResponse.json({ error: '권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
      }
    }

    const searchParams = req.nextUrl.searchParams;
    const status = searchParams.get('status');
    const pr_id = searchParams.get('pr_id');

    const docs = await listRfqs({
      db,
      company_code,
      user: userData,
      uid,
      status,
      pr_id,
    });

    return NextResponse.json({
      success: true,
      rfqs: docs,
      data: docs,
    });
  } catch (error: any) {
    const status = error instanceof RfqError ? error.status : (typeof error?.status === 'number' ? error.status : 500);
    return apiError(error, 'RFQ 목록 조회 중 오류가 발생했습니다.', status);
  }
}
