import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';
import {
  getRfqById,
  cancelRfq,
  RfqError,
} from '@/services/purchase/rfqService';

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

    const callerRole = userData.role as string | undefined;
    const isMasterOrAdmin = callerRole === 'master' || callerRole === 'admin' || callerRole === '대표';
    if (!isMasterOrAdmin) {
      const hasPerm = await checkWritePermission(uid, company_code, 'canManageWarehouse', db);
      if (!hasPerm) {
        return NextResponse.json({ error: '권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
      }
    }

    const data = await getRfqById({
      db,
      company_code,
      id,
      user: userData,
      uid,
    });

    return NextResponse.json({
      success: true,
      rfq: data.rfq,
      quotes: data.quotes,
      comparison: data.comparison,
      result: data.result,
    });
  } catch (error: any) {
    const status = error instanceof RfqError ? error.status : (typeof error?.status === 'number' ? error.status : 500);
    return apiError(error, 'RFQ 조회 중 오류가 발생했습니다.', status);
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

    const callerRole = userData.role as string | undefined;
    const isMasterOrAdmin = callerRole === 'master' || callerRole === 'admin' || callerRole === '대표';
    if (!isMasterOrAdmin) {
      const hasPerm = await checkWritePermission(uid, company_code, 'canManageWarehouse', db);
      if (!hasPerm) {
        return NextResponse.json({ error: '권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
      }
    }

    await cancelRfq({
      db,
      company_code,
      rfq_id: id,
      uid,
    });

    return NextResponse.json({
      success: true,
      message: 'RFQ가 취소되었습니다.',
    });
  } catch (error: any) {
    const status = error instanceof RfqError ? error.status : (typeof error?.status === 'number' ? error.status : 500);
    return apiError(error, 'RFQ 취소 중 오류가 발생했습니다.', status);
  }
}
