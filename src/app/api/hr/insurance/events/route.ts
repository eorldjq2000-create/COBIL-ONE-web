import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { canWriteFiling } from '@/lib/hr/insurance/access.logic';
import {
  getInsuranceEvents,
  createInsuranceEvent,
  updateInsuranceFilingState,
} from '@/services/hr/insurance/insuranceService';
import { containsResidentNumber } from '@/services/hr/insurance/insuranceValidation';
import { guardInsuranceRequest } from '../insuranceGuard';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const guard = await guardInsuranceRequest(req, canWriteFiling);
    if (!guard.success) return guard.response;
    const { company_code } = guard.context;

    const { searchParams } = new URL(req.url);
    const state = searchParams.get('state') || undefined;

    const list = await getInsuranceEvents(company_code, state);
    return NextResponse.json({ success: true, list });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(req: NextRequest) {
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

    const result = await createInsuranceEvent(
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

    return NextResponse.json(
      { success: true, id: result.id, duplicated: result.duplicated },
      { status: 200 }
    );
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const guard = await guardInsuranceRequest(req, canWriteFiling);
    if (!guard.success) return guard.response;
    const { company_code } = guard.context;

    const body = await req.json();
    const id = String(body.id || '').trim();
    const filing_state = body.filing_state;

    const result = await updateInsuranceFilingState(
      company_code,
      id,
      filing_state
    );

    if (result.error) {
      return NextResponse.json(
        { error: result.error },
        { status: result.statusCode || 400 }
      );
    }

    return NextResponse.json({
      success: true,
      id: result.id,
      filing_state: result.filing_state,
    });
  } catch (error) {
    return apiError(error);
  }
}
