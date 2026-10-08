import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';
import {
  getPurchaseRequestById,
  updatePurchaseRequest,
  cancelPurchaseRequest,
  UpdatePurchaseRequestSchema,
  RequisitionError,
} from '@/services/purchase/requisitionService';

type RouteContext = { params: Promise<{ id: string }> | { id: string } };

export async function GET(req: NextRequest, context: RouteContext) {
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
    const { id } = await context.params;
    const db = getAdminDb();

    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    const isWarehouseManager =
      isMasterOrAdmin || (await checkWritePermission(uid, company_code, 'canManageWarehouse', db));

    const doc = await getPurchaseRequestById({
      db,
      company_code,
      id,
      user: userData,
      uid,
      isWarehouseManager,
    });

    return NextResponse.json({ success: true, purchase_request: doc, data: doc });
  } catch (error: any) {
    const status = error instanceof RequisitionError ? error.status : (typeof error?.status === 'number' ? error.status : 500);
    return apiError(error, '구매요청서 조회 중 오류가 발생했습니다.', status);
  }
}

export async function PATCH(req: NextRequest, context: RouteContext) {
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
    const { id } = await context.params;

    const rawBody = await req.json().catch(() => ({}));
    const parseResult = UpdatePurchaseRequestSchema.safeParse(rawBody);
    if (!parseResult.success) {
      return NextResponse.json(
        { error: '요청 본문이 올바르지 않습니다.', details: parseResult.error.issues },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const updated = await updatePurchaseRequest({
      db,
      company_code,
      id,
      payload: parseResult.data,
      uid,
    });

    return NextResponse.json({ success: true, purchase_request: updated, data: updated });
  } catch (error: any) {
    const status = error instanceof RequisitionError ? error.status : (typeof error?.status === 'number' ? error.status : 500);
    return apiError(error, '구매요청서 수정 중 오류가 발생했습니다.', status);
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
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
    const { id } = await context.params;
    const db = getAdminDb();

    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    const isWarehouseManager =
      isMasterOrAdmin || (await checkWritePermission(uid, company_code, 'canManageWarehouse', db));

    await cancelPurchaseRequest({
      db,
      company_code,
      id,
      uid,
      isWarehouseManager,
    });

    return NextResponse.json({ success: true, message: '구매요청서가 취소되었습니다.' });
  } catch (error: any) {
    const status = error instanceof RequisitionError ? error.status : (typeof error?.status === 'number' ? error.status : 500);
    return apiError(error, '구매요청서 취소 중 오류가 발생했습니다.', status);
  }
}
