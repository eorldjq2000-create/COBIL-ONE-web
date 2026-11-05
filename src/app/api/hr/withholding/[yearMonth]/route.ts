import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { canViewPayrollDerived } from '@/lib/hr/insurance/access.logic';
import { getWithholdingData } from '@/services/hr/withholding/withholdingService';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ yearMonth: string }> | { yearMonth: string } }
) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const company_code = authResult.userData.company_code;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    if (!canViewPayrollDerived(authResult.userData)) {
      return NextResponse.json({ error: '원천징수 자료 조회 권한이 없습니다.' }, { status: 403 });
    }

    const { yearMonth } = await params;
    if (!yearMonth || !/^\d{4}-\d{2}$/.test(yearMonth)) {
      return NextResponse.json({ error: 'yearMonth 형식이 올바르지 않습니다. (YYYY-MM)' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const data = await getWithholdingData(adminDb, company_code, yearMonth);

    return NextResponse.json({ success: true, ...data });
  } catch (error: any) {
    return apiError(error);
  }
}
