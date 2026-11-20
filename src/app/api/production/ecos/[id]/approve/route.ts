export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';
import { getEco, updateEcoStatus } from '@/services/production/ecos/ecoService';
import { EcoTransitionError } from '@/lib/production/ecos/ecoTransition';

export async function POST(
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
    const { action, reason, approval_doc_id } = body;

    const eco = await getEco(adminDb, company_code, id);
    if (!eco) {
      return NextResponse.json({ error: '해당 ECO 문서를 찾을 수 없습니다.' }, { status: 404 });
    }

    if (action === 'SUBMIT') {
      const generatedApprovalId = approval_doc_id || `APP-ECO-${id}`;
      await updateEcoStatus(adminDb, company_code, id, 'REVIEW', {
        actor_uid: uid,
        approval_doc_id: generatedApprovalId
      });
      return NextResponse.json({
        success: true,
        status: 'REVIEW',
        approval_doc_id: generatedApprovalId,
        message: '결재가 상신되었습니다.'
      });
    }

    if (action === 'APPROVE') {
      await updateEcoStatus(adminDb, company_code, id, 'APPROVED', { actor_uid: uid });
      return NextResponse.json({
        success: true,
        status: 'APPROVED',
        message: '설계변경(ECO)이 승인되었습니다.'
      });
    }

    if (action === 'REJECT') {
      await updateEcoStatus(adminDb, company_code, id, 'REJECTED', {
        actor_uid: uid,
        rejection_reason: reason || '반려되었습니다.'
      });
      return NextResponse.json({
        success: true,
        status: 'REJECTED',
        message: '설계변경(ECO)이 반려되었습니다.'
      });
    }

    return NextResponse.json({ error: '올바르지 않은 action 입니다. (SUBMIT, APPROVE, REJECT 중 하나)' }, { status: 400 });
  } catch (error: unknown) {
    return apiError(error, undefined, error instanceof EcoTransitionError ? error.status : 500);
  }
}
