import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { canWriteFiling } from '@/lib/hr/insurance/access.logic';
import { reconcileInsurance } from '@/services/hr/insurance/reconcileService';
import { guardInsuranceRequest } from '../insuranceGuard';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const guard = await guardInsuranceRequest(req, canWriteFiling);
    if (!guard.success) return guard.response;
    const { company_code, userData } = guard.context;

    const result = await reconcileInsurance(company_code, userData);
    return NextResponse.json(result);
  } catch (error) {
    return apiError(error);
  }
}
