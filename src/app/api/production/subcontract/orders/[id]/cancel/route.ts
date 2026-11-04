import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { cancelSubcontractOrder } from '@/services/production/subcontract/orderService';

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

    const entitlement = await checkModuleEntitlement(company_code, 'production', userData.role);
    if (!entitlement.allowed) {
      return NextResponse.json({ error: '생산 모듈 구독이 필요합니다.' }, { status: 403 });
    }

    const adminDb = getAdminDb();
    const canWrite = await checkWritePermission(uid, company_code, 'canWriteProduction', adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: '생산 쓰기 권한이 없습니다.' }, { status: 403 });
    }

    const { id } = await params;
    const order = await cancelSubcontractOrder(
      adminDb,
      company_code,
      id,
      { uid, name: userData.name || userData.user_name, rank: userData.rank }
    );

    return NextResponse.json({ success: true, order, message: '외주 발주가 취소되었습니다.' }, { status: 200 });
  } catch (error: unknown) {
    return apiError(error);
  }
}
