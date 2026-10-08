import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import {
  canViewPayrollDerived,
  canWriteFiling,
} from '@/lib/hr/insurance/access.logic';
import { guardInsuranceRequest } from '@/app/api/hr/insurance/insuranceGuard';
import {
  containsResidentNumber,
  getDeductionInput,
  parseYearParam,
  saveDeductionInput,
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
    const uid = searchParams.get('uid');

    if (year === null) {
      return NextResponse.json(
        { error: '유효한 YYYY 형식의 year 파라미터가 필요합니다.' },
        { status: 400 }
      );
    }
    if (!uid || typeof uid !== 'string') {
      return NextResponse.json(
        { error: 'uid 파라미터가 필요합니다.' },
        { status: 400 }
      );
    }

    const result = await getDeductionInput(company_code, year, uid);
    return NextResponse.json(result);
  } catch (error) {
    return apiError(error);
  }
}

export async function PUT(req: NextRequest) {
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

    const targetUid = body.uid ?? body.employee_uid;
    if (!targetUid || typeof targetUid !== 'string') {
      return NextResponse.json(
        { error: '대상 직원의 uid가 필요합니다.' },
        { status: 400 }
      );
    }

    const result = await saveDeductionInput(
      company_code,
      year,
      targetUid,
      body,
      operator_uid,
      userData
    );

    if (result.error) {
      return NextResponse.json(
        { error: result.error },
        { status: result.statusCode || 400 }
      );
    }

    return NextResponse.json({ success: true, input: result.input });
  } catch (error) {
    return apiError(error);
  }
}
