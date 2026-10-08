import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import {
  canViewPayrollDerived,
  canWriteFiling,
} from '@/lib/hr/insurance/access.logic';
import { guardInsuranceRequest } from '@/app/api/hr/insurance/insuranceGuard';
import {
  getDocumentData,
  parseYearParam,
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
    const kind = searchParams.get('kind');
    const uid = searchParams.get('uid');

    if (year === null) {
      return NextResponse.json(
        { error: '유효한 YYYY 형식의 year 파라미터가 필요합니다.' },
        { status: 400 }
      );
    }

    if (!kind || (kind !== 'receipt' && kind !== 'statement')) {
      return NextResponse.json(
        { error: 'kind 파라미터는 receipt 또는 statement여야 합니다.' },
        { status: 400 }
      );
    }

    const result = await getDocumentData(company_code, year, kind, uid);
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
