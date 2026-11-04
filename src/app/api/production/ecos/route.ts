export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';
import { docBranchUid } from '@/lib/branch/docBranch';
import { createEco, listEcos } from '@/services/production/ecos/ecoService';
import { loadEcoImpactData } from '@/services/production/ecos/ecoImpactLoader';
import { EcoStatus } from '@/lib/production/ecos/types';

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
  const bom_id = searchParams.get('bom_id') || undefined;
  const status = (searchParams.get('status') as EcoStatus) || undefined;

  try {
    const adminDb = getAdminDb();
    const ecos = await listEcos(adminDb, company_code, { bom_id, status });
    return NextResponse.json({ success: true, ecos });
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
    const { title, bom_id, reason, from_rev, to_rev, effective_date, new_materials, item_ids, drawing_id } = body;

    if (!title || !bom_id || !reason || !from_rev || !to_rev || !effective_date) {
      return NextResponse.json({ error: '필수 입력 항목이 누락되었습니다.' }, { status: 400 });
    }

    if (!Array.isArray(new_materials) || new_materials.length === 0) {
      return NextResponse.json({ error: '최소 1개 이상의 변경 자재 목록이 필요합니다.' }, { status: 400 });
    }

    const itemsToAnalyze = Array.isArray(item_ids) && item_ids.length > 0
      ? item_ids
      : new_materials.map((m: { name?: string; sku_code?: string }) => m.sku_code || m.name || '').filter(Boolean);

    const impact = body.impact && typeof body.impact === 'object'
      ? body.impact
      : await loadEcoImpactData(adminDb, company_code, { itemIds: itemsToAnalyze, targetBomId: bom_id });

    const branch_uid = docBranchUid({ actor: authResult.userData });

    const ecoId = await createEco(adminDb, company_code, uid, {
      title,
      bom_id,
      item_ids: itemsToAnalyze,
      reason,
      from_rev,
      to_rev,
      effective_date,
      new_materials,
      impact,
      drawing_id: drawing_id || null,
      branch_uid
    });

    return NextResponse.json({
      success: true,
      id: ecoId,
      message: '설계변경(ECO) 요청이 성공적으로 등록되었습니다.'
    });
  } catch (error: unknown) {
    return apiError(error);
  }
}
