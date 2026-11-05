import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { canViewPayrollDerived, canWriteFiling } from '@/lib/hr/insurance/access.logic';
import { finalizeWithholdingReport } from '@/services/hr/withholding/withholdingService';

export async function POST(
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

    const user = authResult.userData;
    const canWrite = user.role === 'master' || user.role === 'admin' || (user.custom_permissions as Record<string, unknown> | undefined)?.canWriteHR === true;
    if (!canViewPayrollDerived(user) || !canWriteFiling(user) || !canWrite) {
      return NextResponse.json({ error: '원천징수 자료 확정 권한이 없습니다.' }, { status: 403 });
    }

    const { yearMonth } = await params;
    if (!yearMonth || !/^\d{4}-\d{2}$/.test(yearMonth)) {
      return NextResponse.json({ error: 'yearMonth 형식이 올바르지 않습니다. (YYYY-MM)' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    try {
      const snapshot = await finalizeWithholdingReport(
        adminDb,
        company_code,
        yearMonth,
        {
          uid: authResult.uid!,
          name: authResult.userData.user_name || authResult.userData.name,
        }
      );

      return NextResponse.json({ success: true, snapshot });
    } catch (finalizeErr: any) {
      if (finalizeErr?.code === 'UNCONFIRMED_PAYROLL_EXISTS') {
        return NextResponse.json(
          { error: '미확정 급여가 존재하여 신고 자료를 확정할 수 없습니다.', code: 'UNCONFIRMED_PAYROLL_EXISTS' },
          { status: 409 }
        );
      }
      throw finalizeErr;
    }
  } catch (error: any) {
    return apiError(error);
  }
}
