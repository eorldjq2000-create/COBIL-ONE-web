import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import {
  canViewPayrollDerived,
  canWriteFiling,
} from '@/lib/hr/insurance/access.logic';
import { guardInsuranceRequest } from '@/app/api/hr/insurance/insuranceGuard';
import {
  containsResidentNumber,
  runYearEndSettlement,
  validateYearBody,
} from '@/services/hr/yearEnd/yearEndService';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const guard = await guardInsuranceRequest(
      req,
      (u) => canViewPayrollDerived(u) && canWriteFiling(u)
    );
    if (!guard.success) return guard.response;
    const { company_code, uid: operator_uid, userData } = guard.context;

    const body = await req.json().catch(() => ({}));
    if (containsResidentNumber(body)) {
      return NextResponse.json(
        { error: '주민등록번호 형태의 입력은 허용되지 않습니다.' },
        { status: 400 }
      );
    }

    const year = validateYearBody(body.year);
    if (year === null) {
      return NextResponse.json(
        { error: '유효한 연도(2020~현재 연도 사이의 정수)가 필요합니다.' },
        { status: 400 }
      );
    }

    const result = await runYearEndSettlement(
      company_code,
      year,
      operator_uid,
      userData
    );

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
