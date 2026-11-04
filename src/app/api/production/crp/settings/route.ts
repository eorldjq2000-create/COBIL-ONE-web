export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';
import { saveCrpSettings, DEFAULT_CRP_SETTINGS } from '@/services/production/crp/crpService';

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
    const docSnap = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('CrpSettings')
      .doc('default')
      .get();

    const data = docSnap.exists ? docSnap.data() : DEFAULT_CRP_SETTINGS;
    return NextResponse.json({ success: true, data });
  } catch (error: unknown) {
    return apiError(error);
  }
}

export async function PUT(req: NextRequest) {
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
    const updated = await saveCrpSettings(adminDb, company_code, body);

    return NextResponse.json({ success: true, data: updated });
  } catch (error: unknown) {
    return apiError(error);
  }
}
