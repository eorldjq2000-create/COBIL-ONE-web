export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { forecastCashFlow } from '@/lib/finance/cashFlowForecastEngine';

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
  } catch (error: any) {
    return apiError(error);
  }
}
