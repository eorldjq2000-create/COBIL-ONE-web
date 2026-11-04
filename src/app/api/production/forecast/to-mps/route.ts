export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';
import { createMpsDraftsFromForecast, DraftProposalItem } from '@/services/production/forecast/forecastMpsService';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: '소속 회사 정보가 누락되었습니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const canWrite = await checkWritePermission(authResult.uid, company_code, 'canWriteProduction', adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: '생산 쓰기 권한이 없습니다.' }, { status: 403 });
    }

    const body = await req.json();
    const items = body.items as DraftProposalItem[];

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: '초안으로 전환할 품목 목록이 비어있습니다.' }, { status: 400 });
    }

    const result = await createMpsDraftsFromForecast(adminDb, company_code, items, authResult.uid);
    return NextResponse.json({
      success: true,
      count: result.count,
      planIds: result.createdPlanIds,
      message: `${result.count}건의 MPS 초안이 등록되었습니다.`,
    });
  } catch (error: unknown) {
    return apiError(error);
  }
}
