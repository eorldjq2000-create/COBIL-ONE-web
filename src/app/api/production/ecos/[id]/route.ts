export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';
import { getEco, updateEcoStatus } from '@/services/production/ecos/ecoService';
import { EcoStatus } from '@/lib/production/ecos/types';
import { EcoTransitionError } from '@/lib/production/ecos/ecoTransition';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await verifyUser(request);
  if (authResult.error || !authResult.userData) {
    return NextResponse.json(
      { error: authResult.error || 'Unauthorized' },
      { status: authResult.status || 401 }
    );
  }

  const { id } = await context.params;
  const company_code = authResult.userData.company_code;

  try {
    const adminDb = getAdminDb();
    const eco = await getEco(adminDb, company_code, id);
    if (!eco) {
      return NextResponse.json({ error: '해당 ECO 문서를 찾을 수 없습니다.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, eco });
  } catch (error: unknown) {
    return apiError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await verifyUser(request);
  if (authResult.error || !authResult.userData) {
    return NextResponse.json(
      { error: authResult.error || 'Unauthorized' },
      { status: authResult.status || 401 }
    );
  }

  const { id } = await context.params;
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
    const { status, rejection_reason, approval_doc_id } = body;

    const validStatuses: EcoStatus[] = ['DRAFT', 'REVIEW', 'APPROVED', 'EFFECTIVE', 'REJECTED'];
    if (!status || !validStatuses.includes(status)) {
      return NextResponse.json({ error: '유효한 상태값이 필요합니다.' }, { status: 400 });
    }

    await updateEcoStatus(adminDb, company_code, id, status, {
      actor_uid: uid,
      rejection_reason,
      approval_doc_id
    });

    return NextResponse.json({ success: true, message: 'ECO 상태가 변경되었습니다.' });
  } catch (error: unknown) {
    return apiError(error, undefined, error instanceof EcoTransitionError ? error.status : 500);
  }
}
