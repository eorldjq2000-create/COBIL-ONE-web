import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { getSubcontractorBalance } from '@/services/production/subcontract/balanceService';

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
    const { searchParams } = new URL(request.url);
    const subcontractorName = searchParams.get('name') || undefined;

    const adminDb = getAdminDb();
    const balance = await getSubcontractorBalance(adminDb, company_code, id, subcontractorName);

    return NextResponse.json({ success: true, balance }, { status: 200 });
  } catch (error: unknown) {
    return apiError(error);
  }
}
