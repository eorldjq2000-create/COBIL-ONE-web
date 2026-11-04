export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';
import { docBranchUid } from '@/lib/branch/docBranch';
import { listDrawings, registerDrawing } from '@/services/production/ecos/drawingService';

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
  const itemId = searchParams.get('itemId') || undefined;
  const rev = searchParams.get('rev') || undefined;

  try {
    const adminDb = getAdminDb();
    const drawings = await listDrawings(adminDb, company_code, itemId, rev);
    return NextResponse.json({ success: true, drawings });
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
    const { item_id, rev, file, status } = body;

    if (!item_id || !rev || !file || !file.name) {
      return NextResponse.json({ error: '도면 품목, 개정 번호, 파일 정보가 필요합니다.' }, { status: 400 });
    }

    const branch_uid = docBranchUid({ actor: authResult.userData });
    const drawingId = await registerDrawing(
      adminDb,
      company_code,
      { item_id, rev, file, status, branch_uid },
      uid
    );

    return NextResponse.json({ success: true, drawingId, message: '도면이 성공적으로 등록되었습니다.' });
  } catch (error: unknown) {
    return apiError(error);
  }
}
