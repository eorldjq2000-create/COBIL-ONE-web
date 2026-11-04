export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';
import { executeForecastRun } from '@/services/production/forecast/forecastRunService';
import { toKstDateString } from '@/lib/kst';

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

    let targetMonth = '';
    try {
      const body = await req.json();
      targetMonth = body.targetMonth || body.target_month;
    } catch {
      // Body may be empty, fallback to current month
    }

    if (!targetMonth || !/^\d{4}-\d{2}$/.test(targetMonth)) {
      targetMonth = toKstDateString(new Date()).slice(0, 7);
    }

    const snapshot = await executeForecastRun(adminDb, company_code, targetMonth, authResult.uid);
    return NextResponse.json({ success: true, data: snapshot });
  } catch (error: unknown) {
    return apiError(error);
  }
}

export async function GET(req: NextRequest) {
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
    const { searchParams } = new URL(req.url);
    const month = searchParams.get('month') || toKstDateString(new Date()).slice(0, 7);
    const normalizedMonth = month.replace('-', '');

    const docSnap = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('ForecastRuns')
      .doc(normalizedMonth)
      .get();

    if (!docSnap.exists) {
      return NextResponse.json({ success: true, data: null });
    }

    return NextResponse.json({ success: true, data: docSnap.data() });
  } catch (error: unknown) {
    return apiError(error);
  }
}
