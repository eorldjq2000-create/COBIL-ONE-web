import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { getStandardCost } from '@/services/costing/standardCostService';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData?.company_code) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const { id } = await context.params;
    if (!id) {
      return NextResponse.json({ error: '품목 ID가 필요합니다.' }, { status: 400 });
    }

    const db = getAdminDb();
    const item = await getStandardCost(db, auth.userData.company_code, id);
    if (!item) {
      return NextResponse.json({ error: '표준원가 정보를 찾을 수 없습니다.' }, { status: 404 });
    }

    return NextResponse.json({ success: true, item });
  } catch (error: unknown) {
    return apiError(error);
  }
}
