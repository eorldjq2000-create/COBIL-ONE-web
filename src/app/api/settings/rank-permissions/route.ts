import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { RankWeight } from '@/constants/rankWeight';
import { buildMatrixFromThreshold, RankPermissionMatrix } from '@/utils/permissions';
import { logWORMEvent } from '@/lib/audit/wormLogger';

// 매트릭스를 수정할 수 있는 최소 RankWeight (이사=90, 대표=100)
const MATRIX_EDIT_MIN_WEIGHT = 90;

function canEditMatrix(role?: string, rank?: string): boolean {
  if (role === 'master' || role === 'admin') return true;
  if (!rank) return false;
  const weight = RankWeight[rank as keyof typeof RankWeight] ?? 0;
  return weight >= MATRIX_EDIT_MIN_WEIGHT;
}

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { company_code: cc } = authResult.userData;
    const db = getAdminDb();

    const companyDoc = await db.collection('Companies').doc(cc).get();
    if (!companyDoc.exists) {
      return NextResponse.json({ error: 'Company not found' }, { status: 404 });
    }

    const companyData = companyDoc.data() || {};

    if (companyData.rankPermissionMatrix) {
      return NextResponse.json({ matrix: companyData.rankPermissionMatrix, migrated: true });
    }

    let threshold = companyData.permissionSettings?.defaultWriteRankLevel ?? 40;
    if (threshold <= 8) {
      const legacyMap: Record<number, number> = { 1: 10, 2: 20, 3: 30, 4: 40, 5: 50, 6: 70, 7: 80, 8: 90 };
      threshold = legacyMap[threshold] ?? 40;
    }

    const matrix = buildMatrixFromThreshold(threshold);
    return NextResponse.json({ matrix, migrated: false });
  } catch (error: any) {
    return apiError(error);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { company_code: cc, role, rank } = authResult.userData;

    if (!canEditMatrix(role, rank)) {
      return NextResponse.json({ error: '매트릭스 편집 권한이 없습니다. (이사/대표 이상 또는 master만 가능)' }, { status: 403 });
    }

    const body = await req.json();
    const { matrix } = body as { matrix: RankPermissionMatrix };

    if (!matrix || typeof matrix !== 'object') {
      return NextResponse.json({ error: 'Invalid request body: matrix is required' }, { status: 400 });
    }

    const db = getAdminDb();
    const companyDoc = await db.collection('Companies').doc(cc).get();
    const changesBefore = companyDoc.exists ? companyDoc.data()?.rankPermissionMatrix : null;

    await db.collection('Companies').doc(cc).update({ rankPermissionMatrix: matrix });

    try {
      await logWORMEvent({
        company_code: cc,
        operator_uid: authResult.uid || 'SYSTEM',
        actionType: 'UPDATE',
        targetModule: 'RankPermissionMatrix',
        targetId: cc,
        reason: 'RankPermissionMatrix 직급별 권한 매트릭스 업데이트',
        before_state: changesBefore ?? null,
        after_state: matrix,
      });
    } catch (e) {
      console.error('[WORM] RankPermissionMatrix update log failed:', e);
    }

    return NextResponse.json({ success: true, matrix });
  } catch (error: any) {
    return apiError(error);
  }
}
