import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { canViewPayrollDerived } from '@/lib/hr/insurance/access.logic';
import { getWithholdingData } from '@/services/hr/withholding/withholdingService';
import { generateWithholdingExcel, generateWithholdingCsv } from '@/lib/hr/withholding/exportHelper';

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
      return NextResponse.json({ error: '원천징수 자료 내보내기 권한이 없습니다.' }, { status: 403 });
    }

    const { yearMonth } = await params;
    if (!yearMonth || !/^\d{4}-\d{2}$/.test(yearMonth)) {
      return NextResponse.json({ error: 'yearMonth 형식이 올바르지 않습니다. (YYYY-MM)' }, { status: 400 });
    }

    const format = request.nextUrl.searchParams.get('format') || 'xlsx';
    const adminDb = getAdminDb();
    const data = await getWithholdingData(adminDb, company_code, yearMonth);

    // 확정본이 있으면 확정본 기준, 없으면 실시간 기준
    const targetSummary = data.snapshot
      ? {
          year_month: data.snapshot.year_month,
          rows: data.snapshot.rows,
          total: data.snapshot.total,
          is_confirmed: true,
          confirmed_at: data.snapshot.confirmed_at,
          confirmed_by: data.snapshot.confirmed_by,
        }
      : data.live_summary;

    if (format === 'csv') {
      const csvContent = generateWithholdingCsv(targetSummary);
      return new NextResponse(csvContent, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="withholding_${yearMonth}.csv"`,
        },
      });
    }

    const excelBuffer = await generateWithholdingExcel(targetSummary);
    return new NextResponse(new Uint8Array(excelBuffer), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="withholding_${yearMonth}.xlsx"`,
      },
    });
  } catch (error: any) {
    return apiError(error);
  }
}
