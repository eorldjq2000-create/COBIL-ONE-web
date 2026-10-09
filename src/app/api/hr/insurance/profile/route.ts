import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { canWriteFiling } from '@/lib/hr/insurance/access.logic';
import {
  getHrFilingProfile,
  updateHrFilingProfile,
} from '@/services/hr/insurance/insuranceService';
import { containsResidentNumber } from '@/services/hr/insurance/insuranceValidation';
import { guardInsuranceRequest } from '../insuranceGuard';
import { adminDb } from '@/lib/firebaseAdmin';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { isCompanyWide } from '@/lib/branch/branchScope';
import { parseHrFilingProfile } from '@/lib/hr/insurance/profileSchema';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const guard = await guardInsuranceRequest(req, canWriteFiling);
    if (!guard.success) return guard.response;
    const { company_code } = guard.context;

    const profile = await getHrFilingProfile(company_code);
    return NextResponse.json({ success: true, profile });
  } catch (error) {
    return apiError(error);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const guard = await guardInsuranceRequest(req, canWriteFiling);
    if (!guard.success) return guard.response;
    const { company_code, uid, userData } = guard.context;

    const isIsolated = await readBranchSwitch(adminDb, company_code);
    if (isIsolated && !isCompanyWide(userData)) {
      return NextResponse.json(
        { error: 'PROFILE_COMPANY_WIDE_ONLY' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    if (containsResidentNumber(body)) {
      return NextResponse.json(
        { error: '주민등록번호 형태의 입력은 허용되지 않습니다.' },
        { status: 400 }
      );
    }

    const parsed = parseHrFilingProfile(body);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: 'INVALID_PROFILE', errors: parsed.errors },
        { status: 400 }
      );
    }

    const profile = await updateHrFilingProfile(
      company_code,
      parsed.profile,
      uid,
      userData
    );

    return NextResponse.json({ success: true, profile });
  } catch (error) {
    return apiError(error);
  }
}
