export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';
import { listBomVersions, createBomVersion } from '@/services/production/ecos/bomRevisionService';

export async function GET(request: NextRequest) {
  const authResult = await verifyUser(request);
  if (authResult.error || !authResult.userData) {
    return NextResponse.json(
      { error: authResult.error || 'Unauthorized' },
      { status: authResult.status || 401 }
    );
  }

  const company_code = authResult.userData.company_code;
  const { searchParams } = new URL(request.url);
  const bomId = searchParams.get('bomId');

  if (!bomId) {
    return NextResponse.json({ error: 'bomId 파라미터가 필요합니다.' }, { status: 400 });
  }

  try {
    const adminDb = getAdminDb();
    const versions = await listBomVersions(adminDb, company_code, bomId);
    return NextResponse.json({ success: true, versions });
  } catch (error: unknown) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  const authResult = await verifyUser(request);
  if (authResult.error || !authResult.userData) {
    return NextResponse.json(
      { error: authResult.error || 'Unauthorized' },
      { status: authResult.status || 401 }
    );
  }

  const company_code = authResult.userData.company_code;
  const uid = authResult.uid;
  const adminDb = getAdminDb();

  const canWrite = await checkWritePermission(uid, company_code, 'canWriteProduction', adminDb);
  if (!canWrite) {
    return NextResponse.json(
      { error: '생산/MES 쓰기 권한이 없습니다. (권한: canWriteProduction)' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const { bomId, rev, effective_date, materials, product_name, product_code, unit, note, eco_id } = body;

    if (!bomId || !rev || !effective_date || !product_name || !Array.isArray(materials)) {
      return NextResponse.json({ error: '필수 입력 항목이 누락되었습니다.' }, { status: 400 });
    }

    const versionId = await createBomVersion(
      adminDb,
      company_code,
      bomId,
      { rev, effective_date, materials, product_name, product_code, unit, note, eco_id },
      uid
    );

    return NextResponse.json({ success: true, versionId, message: 'BOM 버전이 등록되었습니다.' });
  } catch (error: unknown) {
    return apiError(error);
  }
}
