import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { canWriteFiling } from '@/lib/hr/insurance/access.logic';
import {
  getInsuranceStatuses,
  updateInsuranceStatus,
} from '@/services/hr/insurance/insuranceService';
import { containsResidentNumber } from '@/services/hr/insurance/insuranceValidation';
import { guardInsuranceRequest } from '../insuranceGuard';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const guard = await guardInsuranceRequest(req, canWriteFiling);
    if (!guard.success) return guard.response;
    const { company_code } = guard.context;

    const list = await getInsuranceStatuses(company_code);
    return NextResponse.json({ success: true, list });
  } catch (error) {
    return apiError(error);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const guard = await guardInsuranceRequest(req, canWriteFiling);
    if (!guard.success) return guard.response;
    const { company_code, uid, userData } = guard.context;

    const body = await req.json();
    if (containsResidentNumber(body)) {
      return NextResponse.json(
        { error: '주민등록번호 형태의 입력은 허용되지 않습니다.' },
        { status: 400 }
      );
    }

    const result = await updateInsuranceStatus(
      company_code,
      body,
      uid,
      userData
    );

    if (result.error) {
      return NextResponse.json(
        { error: result.error },
        { status: result.statusCode || 400 }
      );
    }

    return NextResponse.json({ success: true, status: result.status });
  } catch (error) {
    return apiError(error);
  }
}
