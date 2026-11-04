export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { getEco } from '@/services/production/ecos/ecoService';
import { loadEcoImpactData } from '@/services/production/ecos/ecoImpactLoader';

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

  try {
    const adminDb = getAdminDb();
    let itemIds: string[] = [];
    let targetBomId: string | undefined;

    if (id === 'preview') {
      const body = await request.json().catch(() => ({}));
      itemIds = Array.isArray(body.itemIds) ? body.itemIds : [];
      targetBomId = body.bomId;
    } else {
      const eco = await getEco(adminDb, company_code, id);
      if (!eco) {
        return NextResponse.json({ error: '해당 ECO 문서를 찾을 수 없습니다.' }, { status: 404 });
      }
      itemIds = eco.item_ids || [];
      targetBomId = eco.bom_id;
    }

    const impact = await loadEcoImpactData(adminDb, company_code, {
      itemIds,
      targetBomId
    });

    return NextResponse.json({ success: true, impact });
  } catch (error: unknown) {
    return apiError(error);
  }
}
