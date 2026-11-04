export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { ehsDenied } from '@/lib/ehs/permissions';
import { resolveEhsBranchScope } from '@/lib/ehs/branchScope';
import { createRiskSchema } from '@/lib/ehs/validation';
import { getRiskAssessments, createRiskAssessment } from '@/services/ehs/riskService';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const denied = await ehsDenied(authResult.uid, authResult.userData, 'view');
    if (denied) return denied;

    const { searchParams } = new URL(req.url);
    const branchesParam = searchParams.get('branches');
    const branchScope = resolveEhsBranchScope(authResult.userData, branchesParam);

    const items = await getRiskAssessments(company_code, branchScope);
    return NextResponse.json({ success: true, items });
  } catch (err: unknown) {
    return apiError(err, '위험성 평가 목록 조회 중 오류가 발생했습니다.', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code, uid, user_name, name, branch_code, branch } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const denied = await ehsDenied(authResult.uid, authResult.userData, 'write');
    if (denied) return denied;

    const body = await req.json();
    const parsed = createRiskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: '입력 데이터가 올바르지 않습니다.', details: parsed.error.issues },
        { status: 400 }
      );
    }

    const operator = {
      uid,
      name: user_name || name,
      branch_uid: branch_code || branch,
    };

    const item = await createRiskAssessment(company_code, parsed.data, operator);
    return NextResponse.json({ success: true, item }, { status: 201 });
  } catch (err: unknown) {
    return apiError(err, '위험성 평가 등록 중 오류가 발생했습니다.', 500);
  }
}
