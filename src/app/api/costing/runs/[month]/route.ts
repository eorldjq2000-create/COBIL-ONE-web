import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';
import {
  executeMonthlyCostRun,
  getCostRun,
  MonthNotLockedError,
} from '@/services/costing/costRunService';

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
      return NextResponse.json({ error: '해당 월의 원가 계산 결과를 찾을 수 없습니다.' }, { status: 404 });
    }

    return NextResponse.json({ success: true, run });
  } catch (error: unknown) {
    return apiError(error);
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ month: string }> }
) {
  let requestedMonth = '';
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData?.company_code || !auth.uid) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const { month } = await context.params;
    requestedMonth = month;
    if (!month || !/^\d{4}-\d{2}$/.test(month)) {
      return NextResponse.json({ error: '유효한 월(YYYY-MM) 형식이 아닙니다.' }, { status: 400 });
    }

    const cc = auth.userData.company_code;
    const db = getAdminDb();

    const isMasterOrAdmin = auth.userData.role === 'master' || auth.userData.role === 'admin';
    let canWrite = isMasterOrAdmin;
    if (!canWrite) {
      const [pProd, pFin] = await Promise.all([
        checkWritePermission(auth.uid, cc, 'canWriteProduction', db).catch(() => false),
        checkWritePermission(auth.uid, cc, 'canWriteFinance', db).catch(() => false),
      ]);
      canWrite = pProd || pFin;
    }

    if (!canWrite) {
      return NextResponse.json({ error: '월 실제원가 계산 권한이 없습니다.' }, { status: 403 });
    }

    const run = await executeMonthlyCostRun(db, cc, month, {
      uid: auth.uid,
      name: auth.userData.name || auth.userData.user_name,
      rank: auth.userData.rank,
      branchCode: auth.userData.branch_code || auth.userData.branch,
    });

    return NextResponse.json({ success: true, run });
  } catch (error: unknown) {
    if (
      error instanceof MonthNotLockedError ||
      (error as { code?: string })?.code === 'ACCOUNTING_MONTH_NOT_LOCKED'
    ) {
      return NextResponse.json(
        { error: `${requestedMonth || '해당'} 회계 마감 후 계산할 수 있습니다.` },
        { status: 409 }
      );
    }
    return apiError(error);
  }
}
