import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import {
  canViewPayrollDerived,
  canWriteFiling,
} from '@/lib/hr/insurance/access.logic';
import { guardInsuranceRequest } from '@/app/api/hr/insurance/insuranceGuard';
import {
  confirmSettlement,
  containsResidentNumber,
  getSettlements,
  parseYearParam,
  validateYearBody,
} from '@/services/hr/yearEnd/yearEndService';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const guard = await guardInsuranceRequest(
      req,
      (u) => canViewPayrollDerived(u) && canWriteFiling(u)
    );
    if (!guard.success) return guard.response;
    const { company_code } = guard.context;

    const { searchParams } = new URL(req.url);
    const year = parseYearParam(searchParams.get('year'));

    if (year === null) {
      return NextResponse.json(
        { error: '유효한 YYYY 형식의 year 파라미터가 필요합니다.' },
        { status: 400 }
      );
    }

    const result = await getSettlements(company_code, year);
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

export async function PATCH(req: NextRequest) {
  try {
    const guard = await guardInsuranceRequest(
      req,
      (u) => canViewPayrollDerived(u) && canWriteFiling(u)
    );
    if (!guard.success) return guard.response;
    const { company_code, uid: operator_uid } = guard.context;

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

    const uid = body.uid ?? body.employee_uid;
    if (!uid || typeof uid !== 'string') {
      return NextResponse.json(
        { error: '대상 직원의 uid가 필요합니다.' },
        { status: 400 }
      );
    }

    const result = await confirmSettlement(
      company_code,
      year,
      uid,
      body,
      operator_uid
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
