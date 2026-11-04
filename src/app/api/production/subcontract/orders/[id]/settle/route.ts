import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';
import { settleSubcontractOrder } from '@/services/production/subcontract/settleService';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const { uid, userData } = authResult;
    const company_code = userData.company_code;

    const adminDb = getAdminDb();
    const canProd = await checkWritePermission(uid, company_code, 'canWriteProduction', adminDb);
    const canFinance = await checkWritePermission(uid, company_code, 'canWriteFinance', adminDb);
    if (!canProd && !canFinance) {
      return NextResponse.json({ error: '정산 처리 권한이 없습니다.' }, { status: 403 });
    }

    const { id } = await params;
    const idempotencyKey = request.headers.get('Idempotency-Key') || null;

    const result = await settleSubcontractOrder(
      adminDb,
      company_code,
      {
        order_id: id,
        idempotency_key: idempotencyKey,
      },
      { uid, role: userData.role, userData }
    );

    return NextResponse.json(result, { status: 200 });
  } catch (error: unknown) {
    return apiError(error);
  }
}
