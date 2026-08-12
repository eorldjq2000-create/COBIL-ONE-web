import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { RankWeight } from '@/constants/rankWeight';
import { buildMatrixFromThreshold, RankPermissionMatrix } from '@/utils/permissions';
import { logWORMEvent } from '@/lib/audit/wormLogger';

// 매트릭스를 수정할 수 있는 최소 RankWeight (이사=90, 대표=100)
const MATRIX_EDIT_MIN_WEIGHT = 90;

/**
 * 호출자가 이 매트릭스를 편집할 수 있는지 검사 (master OR rank >= 이사)
 */
function canEditMatrix(role: string, rank?: string): boolean {
  if (role === 'master' || role === 'admin') return true;
  if (!rank) return false;
  const weight = RankWeight[rank as keyof typeof RankWeight] ?? 0;
  return weight >= MATRIX_EDIT_MIN_WEIGHT;
}

/**
 * GET /api/settings/rank-permissions
 * 회사의 rankPermissionMatrix를 반환.
 * 아직 필드가 없는 회사(마이그레이션 전)는 기존 defaultWriteRankLevel로 즉석 변환.
 */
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

    const companyData = companyDoc.data()!;

    // 이미 매트릭스가 있으면 그대로 반환
    if (companyData.rankPermissionMatrix) {
      return NextResponse.json({ matrix: companyData.rankPermissionMatrix, migrated: true });
    }

    // Lazy migration: 기존 threshold 기반으로 변환 (DB에 저장하지 않음 — PUT/POST 시 저장)
    let threshold = companyData.permissionSettings?.defaultWriteRankLevel ?? 40;
    // 구 1~8 스케일 변환
    if (threshold <= 8) {
      const legacyMap: Record<number, number> = { 1: 10, 2: 20, 3: 30, 4: 40, 5: 50, 6: 70, 7: 80, 8: 90 };
      threshold = legacyMap[threshold] ?? 40;
    }

    const matrix = buildMatrixFromThreshold(threshold);
    return NextResponse.json({ matrix, migrated: false });
  } catch (error: any) {
    console.error('[rank-permissions GET error]', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * PUT /api/settings/rank-permissions
 * 새 매트릭스 전체 또는 특정 [rank][module] 값을 저장.
 * 호출자가 master 또는 RankWeight >= 90 (이사/대표) 인지 서버에서 재검증.
 */
export async function PUT(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { company_code: cc, role, rank } = authResult.userData;

    // 서버 사이드 권한 재검증 (클라이언트 가드만 믿지 않음)
    if (!canEditMatrix(role, rank)) {
      return NextResponse.json({ error: '매트릭스 편집 권한이 없습니다. (이사/대표 이상 또는 master만 가능)' }, { status: 403 });
    }

    const body = await req.json();
    const { matrix } = body as { matrix: RankPermissionMatrix };

    if (!matrix || typeof matrix !== 'object') {
      return NextResponse.json({ error: 'Invalid request body: matrix is required' }, { status: 400 });
    }

    const db = getAdminDb();

    // 변경 전 매트릭스 조회 (WORM 감사로그용)
    const companyDoc = await db.collection('Companies').doc(cc).get();
    const changesBefore = companyDoc.exists ? companyDoc.data()?.rankPermissionMatrix : null;

    // 테넌트 격리: 인증된 사용자의 company_code와 대상이 같은지는 verifyUser가 보장
    await db.collection('Companies').doc(cc).update({ rankPermissionMatrix: matrix });

    // WORM 감사 로그 기록
    await logWORMEvent({
      company_code: cc,
      operator_uid: authResult.uid,
      actionType: 'UPDATE',
      targetModule: 'RankPermissionMatrix',
      targetId: cc,
      changesBefore,
      changesAfter: matrix
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('[rank-permissions PUT error]', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

// POST는 PUT과 동일하게 처리 (幂等성)
export { PUT as POST };
