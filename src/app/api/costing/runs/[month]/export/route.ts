import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { generateCostRunExcel } from '@/lib/costing/excelExport';
import { getCostRun } from '@/services/costing/costRunService';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ month: string }> }
) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData?.company_code) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const { month } = await context.params;
    if (!month || !/^\d{4}-\d{2}$/.test(month)) {
      return NextResponse.json({ error: '유효한 월(YYYY-MM) 형식이 아닙니다.' }, { status: 400 });
    }

    const db = getAdminDb();
    const run = await getCostRun(db, auth.userData.company_code, month);
    if (!run) {
      return NextResponse.json({ error: '내보낼 원가 계산 결과가 없습니다.' }, { status: 404 });
    }

    const buffer = await generateCostRunExcel(run);

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="cost-run-${month}.xlsx"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error: unknown) {
    return apiError(error);
  }
}
