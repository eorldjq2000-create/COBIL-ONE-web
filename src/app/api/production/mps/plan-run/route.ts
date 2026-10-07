import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { executeMpsPlanRun } from '@/lib/production/mpsPlanRun';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const userCompanyCode = authResult.userData.company_code;

    const body = await req.json();
    const { company_code, planIds } = body;

    const targetCompanyCode = company_code || userCompanyCode;
    if (!targetCompanyCode) {
      return NextResponse.json({ error: '회사 코드가 누락되었습니다.' }, { status: 400 });
    }

    if (userCompanyCode !== targetCompanyCode) {
      return NextResponse.json({ error: '🚨 [보안 거부] 타사 생산계획 권한이 없습니다.' }, { status: 403 });
    }

    const adminDb = getAdminDb();
    const canWrite = await checkWritePermission(authResult.uid, targetCompanyCode, 'canWriteProduction', adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: '생산/MES 쓰기 권한이 없습니다. (권한: canWriteProduction)' }, { status: 403 });
    }

    if (
      !planIds ||
      !Array.isArray(planIds) ||
      planIds.length < 1 ||
      planIds.length > 20 ||
      planIds.some((id: any) => typeof id !== 'string' || id.trim() === '')
    ) {
      return NextResponse.json({ error: '유효한 planIds 목록이 필요합니다 (1~20개).' }, { status: 400 });
    }

    const results = await executeMpsPlanRun(adminDb, targetCompanyCode, planIds, authResult.uid);
    return NextResponse.json({ results });
  } catch (err: any) {
    return apiError(err);
  }
}
