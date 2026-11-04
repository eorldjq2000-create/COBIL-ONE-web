export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ month: string }> }
) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: '소속 회사 정보가 누락되었습니다.' }, { status: 400 });
    }

    const { month } = await context.params;
    const cleanMonth = (month || '').replace('-', '');

    if (!cleanMonth) {
      return NextResponse.json({ error: '조회 월 파라미터가 유효하지 않습니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const docSnap = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('ForecastRuns')
      .doc(cleanMonth)
      .get();

    if (!docSnap.exists) {
      return NextResponse.json({ success: true, data: null });
    }

    return NextResponse.json({ success: true, data: docSnap.data() });
  } catch (error: unknown) {
    return apiError(error);
  }
}
