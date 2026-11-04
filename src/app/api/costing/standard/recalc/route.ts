import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';
import { recalculateAllStandardCosts } from '@/services/costing/standardCostService';

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData?.company_code || !auth.uid) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const cc = auth.userData.company_code;
    const db = getAdminDb();

    const isMasterOrAdmin = auth.userData.role === 'master' || auth.userData.role === 'admin';
    let canWrite = isMasterOrAdmin;
    if (!canWrite) {
      const [pProd, pFin] = await Promise.all([
        checkWritePermission(auth.uid, cc, 'canWriteProduction', db).catch(() => false),
        checkWritePermission(auth.uid, cc, 'canWriteFinance', db).catch(() => false),
      ]);
      canWrite = pProd || pFin;
    }

    if (!canWrite) {
      return NextResponse.json({ error: '표준원가 계산 권한이 없습니다.' }, { status: 403 });
    }

    const items = await recalculateAllStandardCosts(db, cc, { uid: auth.uid });

    return NextResponse.json({
      success: true,
      count: items.length,
      items,
      message: `${items.length}개 제품의 표준원가가 재계산되었습니다.`,
    });
  } catch (error: unknown) {
    return apiError(error);
  }
}
