export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { apiError } from '@/lib/apiErrorResponse';
import { toKstDateString } from '@/lib/kst';
import { forecastCashFlow } from '@/lib/finance/cashFlowForecastEngine';
import { buildCashFlowInputs } from '@/lib/finance/cashFlowInputs';

// GET /api/finance/cash-flow/forecast - 실데이터 기반 현금흐름 30/60/90일 예측
export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.status !== 200 || !authResult.uid || !authResult.userData?.company_code) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status !== 200 ? authResult.status : 401 }
      );
    }

    const { uid, userData } = authResult;
    const company_code = userData.company_code;
    const adminDb = getAdminDb();

    const canView = await checkViewPermission(uid, company_code, 'canViewFinance', adminDb, userData);
    if (!canView) {
      return NextResponse.json(
        { error: '재무/회계 조회 권한이 없습니다. (권한: canViewFinance)' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);

    const daysRaw = searchParams.get('days');
    let days = 90;
    if (daysRaw !== null && daysRaw !== '') {
      const parsedDays = Number(daysRaw);
      if (!Number.isInteger(parsedDays) || ![30, 60, 90].includes(parsedDays)) {
        return NextResponse.json(
          { error: 'days 파라미터는 30, 60, 90 중 하나여야 합니다.' },
          { status: 400 }
        );
      }
      days = parsedDays;
    }

    const arDaysRaw = searchParams.get('arDays');
    let arDays = 30;
    if (arDaysRaw !== null && arDaysRaw !== '') {
      const parsedAr = Number(arDaysRaw);
      if (!Number.isInteger(parsedAr) || parsedAr < 0 || parsedAr > 180) {
        return NextResponse.json(
          { error: 'arDays 파라미터는 0~180 사이의 정수여야 합니다.' },
          { status: 400 }
        );
      }
      arDays = parsedAr;
    }

    const apDaysRaw = searchParams.get('apDays');
    let apDays = 30;
    if (apDaysRaw !== null && apDaysRaw !== '') {
      const parsedAp = Number(apDaysRaw);
      if (!Number.isInteger(parsedAp) || parsedAp < 0 || parsedAp > 180) {
        return NextResponse.json(
          { error: 'apDays 파라미터는 0~180 사이의 정수여야 합니다.' },
          { status: 400 }
        );
      }
      apDays = parsedAp;
    }

    const [bankSnap, arSnap, apSnap] = await Promise.all([
      adminDb.collection('Companies').doc(company_code).collection('BankAccounts').limit(2000).get(),
      adminDb.collection('Companies').doc(company_code).collection('clientReceivables').limit(2000).get(),
      adminDb.collection('Companies').doc(company_code).collection('supplierPayables').limit(2000).get(),
    ]);

    const truncated = bankSnap.docs.length >= 2000 || arSnap.docs.length >= 2000 || apSnap.docs.length >= 2000;

    const bankAccounts = bankSnap.docs.map((doc) => doc.data());
    const receivables = arSnap.docs.map((doc) => doc.data());
    const payables = apSnap.docs.map((doc) => doc.data());

    const asOf = toKstDateString();
    const inputs = buildCashFlowInputs({
      bankAccounts,
      receivables,
      payables,
      today: asOf,
      arDays,
      apDays,
    });

    const forecast = forecastCashFlow({
      initialCashBalance: inputs.initialCashBalance,
      inflows: inputs.inflows,
      outflows: inputs.outflows,
      daysAhead: days,
    });

    return NextResponse.json({
      success: true,
      forecast,
      assumptions: {
        arDays,
        apDays,
        asOf,
      },
      initialCashMissing: inputs.initialCashMissing,
      overdueInflow: inputs.overdueInflow,
      overdueOutflow: inputs.overdueOutflow,
      counts: inputs.counts,
      truncated,
    });
  } catch (error: unknown) {
    return apiError(error);
  }
}

// POST /api/finance/cash-flow/forecast - 현금흐름 30/60/90일 예측
export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    const { company_code, role } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const entitlement = await checkModuleEntitlement(company_code, 'finance', role);
    if (!entitlement.allowed) {
      return NextResponse.json({ error: entitlement.reason || 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const { initialCashBalance, inflows = [], outflows = [], daysAhead = 90 } = body;

    if (initialCashBalance === undefined || isNaN(Number(initialCashBalance))) {
      return NextResponse.json(
        { error: 'initialCashBalance(기초 현금 잔액)은 필수 숫자 필드입니다.' },
        { status: 400 }
      );
    }

    const result = forecastCashFlow({
      initialCashBalance: Number(initialCashBalance),
      inflows: Array.isArray(inflows) ? inflows : [],
      outflows: Array.isArray(outflows) ? outflows : [],
      daysAhead: Number(daysAhead || 90),
    });

    return NextResponse.json({ success: true, forecast: result });
  } catch (error: unknown) {
    return apiError(error);
  }
}
