import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import {
  canViewPayrollDerived,
  canWriteFiling,
} from '@/lib/hr/insurance/access.logic';
import {
  generateInsuranceLedger,
  getInsuranceLedger,
} from '@/services/hr/insurance/ledgerService';
import { isValidMonthString } from '@/services/hr/insurance/insuranceValidation';
import { guardInsuranceRequest } from '../insuranceGuard';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const guard = await guardInsuranceRequest(req, canViewPayrollDerived);
    if (!guard.success) return guard.response;
    const { company_code } = guard.context;

    const { searchParams } = new URL(req.url);
    const month = searchParams.get('month');

    if (!isValidMonthString(month)) {
      return NextResponse.json(
        { error: '유효한 YYYY-MM 형식의 month 파라미터가 필요합니다.' },
        { status: 400 }
      );
    }

    const result = await getInsuranceLedger(company_code, month);
    return NextResponse.json(result);
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const guard = await guardInsuranceRequest(
      req,
      (u) => canViewPayrollDerived(u) && canWriteFiling(u)
    );
    if (!guard.success) return guard.response;
    const { company_code } = guard.context;

    const body = await req.json().catch(() => ({}));
    const month = body.month;

    if (!isValidMonthString(month)) {
      return NextResponse.json(
        { error: '유효한 YYYY-MM 형식의 month가 필요합니다.' },
        { status: 400 }
      );
    }

    const result = await generateInsuranceLedger(company_code, month);
    if (result.error) {
      return NextResponse.json(
        { error: result.error },
        { status: result.statusCode || 400 }
      );
    }

    return NextResponse.json(result);
  } catch (error) {
    return apiError(error);
  }
}
