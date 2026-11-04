export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';
import { executeCrpCalculation } from '@/services/production/crp/crpService';
import { toKstDateString, kstDateStringAfterDays } from '@/lib/kst';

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

    let startDate = '';
    let endDate = '';
    let bucketType = 'WEEK';
    let utilizationRate: number | undefined;

    try {
      const body = await req.json();
      startDate = body.startDate || body.start_date;
      endDate = body.endDate || body.end_date;
      bucketType = body.bucketType || body.bucket_type || 'WEEK';
      utilizationRate = body.utilizationRate ? Number(body.utilizationRate) : undefined;
    } catch {
      // Body may be empty, use defaults
    }

    if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      startDate = toKstDateString(new Date());
    }
    if (!endDate || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      endDate = kstDateStringAfterDays(60);
    }

    const snapshot = await executeCrpCalculation(adminDb, company_code, {
      startDate,
      endDate,
      bucketType: bucketType === 'DAY' ? 'DAY' : 'WEEK',
      utilizationRate,
      uid: authResult.uid,
    });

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
    const snap = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('CrpRuns')
      .orderBy('created_at', 'desc')
      .limit(1)
      .get();

    if (snap.empty) {
      return NextResponse.json({ success: true, data: null });
    }

    return NextResponse.json({ success: true, data: snap.docs[0].data() });
  } catch (error: unknown) {
    return apiError(error);
  }
}
