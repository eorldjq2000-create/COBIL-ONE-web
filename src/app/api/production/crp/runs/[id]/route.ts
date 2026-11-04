export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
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

    const { id } = await context.params;
    if (!id) {
      return NextResponse.json({ error: '조회할 실행 ID가 누락되었습니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const docSnap = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('CrpRuns')
      .doc(id)
      .get();

    if (!docSnap.exists) {
      return NextResponse.json({ error: '해당 CRP 실행 기록을 찾을 수 없습니다.' }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: docSnap.data() });
  } catch (error: unknown) {
    return apiError(error);
  }
}
