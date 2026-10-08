import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import {
  submitPurchaseRequest,
  RequisitionError,
} from '@/services/purchase/requisitionService';

type RouteContext = { params: Promise<{ id: string }> | { id: string } };

export async function POST(req: NextRequest, context: RouteContext) {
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

    const body = await req.json().catch(() => ({}));
    const approval_line = Array.isArray(body?.approval_line) ? body.approval_line : undefined;

    const db = getAdminDb();
    const result = await submitPurchaseRequest({
      db,
      company_code,
      id,
      uid,
      approval_line,
    });

    return NextResponse.json({
      success: true,
      approval_id: result.approval_id,
      status: result.status,
    });
  } catch (error: any) {
    const status = error instanceof RequisitionError ? error.status : (typeof error?.status === 'number' ? error.status : 500);
    return apiError(error, '구매요청서 상신 중 오류가 발생했습니다.', status);
  }
}
