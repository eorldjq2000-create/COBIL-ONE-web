import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { getSubcontractOrder } from '@/services/production/subcontract/orderService';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const company_code = authResult.userData.company_code;
    const entitlement = await checkModuleEntitlement(company_code, 'production', authResult.userData.role);
    if (!entitlement.allowed) {
      return NextResponse.json({ error: '생산 모듈 구독이 필요합니다.' }, { status: 403 });
    }

    const { id } = await params;
    const adminDb = getAdminDb();
    const order = await getSubcontractOrder(adminDb, company_code, id);

    if (!order) {
      return NextResponse.json({ error: '외주 발주서를 찾을 수 없습니다.' }, { status: 404 });
    }

    return NextResponse.json({ success: true, order }, { status: 200 });
  } catch (error: unknown) {
    return apiError(error);
  }
}
