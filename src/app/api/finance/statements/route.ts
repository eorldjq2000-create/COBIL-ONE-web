import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { apiError } from '@/lib/apiErrorResponse';
import {
  buildTrialBalance,
  buildIncomeStatement,
  buildBalanceSheet,
  StatementRawEntry,
} from '@/lib/finance/statements';
import { buildMonthlyPnl } from '@/lib/finance/monthlyPnl';
import { branchScope } from '@/lib/branch/branchScope';
import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }

    const { searchParams } = new URL(req.url);
    const from = searchParams.get('from');
    const to = searchParams.get('to');

    if (!from || !to || !DATE_REGEX.test(from) || !DATE_REGEX.test(to) || from > to) {
      return NextResponse.json(
        { error: '잘못된 기간 형식입니다. (YYYY-MM-DD 형식이며 from <= to 여야 합니다.)' },
        { status: 400 }
      );
    }

    const uid = authResult.uid;
    const company_code = authResult.userData.company_code;
    const adminDb = getAdminDb();

    const canView = await checkViewPermission(
      uid,
      company_code,
      'canViewFinance',
      adminDb,
      authResult.userData
    );

    if (!canView) {
      return NextResponse.json(
        { error: '재무제표 조회 권한이 없습니다. (canViewFinance)' },
        { status: 403 }
      );
    }

    const switchOn = await readBranchSwitch(adminDb, company_code);
    const scope = branchScope(authResult.userData, switchOn);

    const snap = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('JournalEntries')
      .where('date', '<=', to)
      .select('date', 'status', 'lines', 'branch_uid')
      .limit(20001)
      .get();

    const truncated = snap.docs.length > 20000;
    const docs = truncated ? snap.docs.slice(0, 20000) : snap.docs;
    const rawEntries: StatementRawEntry[] = docs.map((doc) => ({ id: doc.id, ...doc.data() }) as StatementRawEntry);
    const entries = filterByScope(rawEntries, scope);

    const tbResult = buildTrialBalance(entries, from, to);
    const incomeStatement = buildIncomeStatement(tbResult);
    const balanceSheet = buildBalanceSheet(tbResult);

    const groupBy = searchParams.get('groupBy');
    const monthly = groupBy === 'month' ? buildMonthlyPnl(entries, from, to) : undefined;

    const trialBalance = {
      rows: tbResult.rows,
      totals: tbResult.totals,
      balanced: tbResult.balanced,
    };

    return NextResponse.json(
      {
        trialBalance,
        incomeStatement,
        balanceSheet,
        ...(monthly ? { monthly } : {}),
        warnings: tbResult.warnings,
        truncated,
      },
      {
        headers: { 'Cache-Control': 'no-store' },
      }
    );
  } catch (error: unknown) {
    return apiError(error, '재무제표 조회 중 서버 오류가 발생했습니다.', 500);
  }
}
