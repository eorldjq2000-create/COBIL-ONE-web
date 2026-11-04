export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { ehsDenied } from '@/lib/ehs/permissions';
import { resolveEhsBranchScope } from '@/lib/ehs/branchScope';
import { getRiskAssessments } from '@/services/ehs/riskService';
import { getSafetyInspections } from '@/services/ehs/inspectionService';
import { getIncidents } from '@/services/ehs/incidentService';
import { getReviews } from '@/services/ehs/reviewService';
import { calculateEhsSummary } from '@/lib/ehs/summary';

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

    const [risks, inspections, incidents, reviews] = await Promise.all([
      getRiskAssessments(company_code, branchScope),
      getSafetyInspections(company_code, branchScope),
      getIncidents(company_code, branchScope),
      getReviews(company_code, branchScope),
    ]);

    const summary = calculateEhsSummary({ risks, inspections, incidents, reviews });

    return NextResponse.json({ success: true, summary });
  } catch (err: unknown) {
    return apiError(err, '환경·산업안전 요약 정보 조회 중 오류가 발생했습니다.', 500);
  }
}
