import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { RankWeight } from '@/constants/rankWeight';
import { resolveCompanyMatrix } from '@/utils/permissions/clientPermissions';
import type { RankPermissionMatrix } from '@/utils/permissions/types';
import { resolveViewPermission, VIEW_KEYS } from '@/utils/permissions/viewPermissions';
import { ALLOWED_RANKS, RankPermissionMatrixSchema } from '@/validators/rankPermissions.schema';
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
    const hasStoredMatrix = Boolean(
      companyData.rankPermissionMatrix && typeof companyData.rankPermissionMatrix === 'object'
    );
    const migrated = hasStoredMatrix;

    const baseMatrix: RankPermissionMatrix = hasStoredMatrix
      ? companyData.rankPermissionMatrix
      : (resolveCompanyMatrix(companyData) || {});

    // 각 직급 행에서 보기 키 값이 boolean이 아니면 resolveViewPermission으로 채워 응답 (저장은 하지 않음)
    const filledMatrix: Record<string, Record<string, boolean>> = {};
    for (const rank of ALLOWED_RANKS) {
      const existingRow = (baseMatrix as any)[rank] || {};
      const row: Record<string, boolean> = { ...existingRow };

      for (const viewKey of VIEW_KEYS) {
        if (typeof row[viewKey] !== 'boolean') {
          row[viewKey] = resolveViewPermission(
            { role: 'staff', rank },
            baseMatrix,
            viewKey
          );
        }
      }
      filledMatrix[rank] = row;
    }

    return NextResponse.json({ matrix: filledMatrix, migrated });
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
    const matrix = body?.matrix;

    if (!matrix || typeof matrix !== 'object') {
      return NextResponse.json({ error: 'Invalid request body: matrix is required' }, { status: 400 });
    }

    // 스키마 검증: 10개 직급만, 12개 허용 키만, boolean 값만 허용 (실패 시 400 및 update/WORM 0회)
    const validationResult = RankPermissionMatrixSchema.safeParse(matrix);
    if (!validationResult.success) {
      return NextResponse.json(
        { error: 'Invalid request body: matrix validation failed', details: validationResult.error.format() },
        { status: 400 }
      );
    }

    const validMatrix = validationResult.data;
    const db = getAdminDb();
    const companyDoc = await db.collection('Companies').doc(cc).get();
    const changesBefore = companyDoc.exists ? companyDoc.data()?.rankPermissionMatrix : null;

    await db.collection('Companies').doc(cc).update({ rankPermissionMatrix: validMatrix });

    try {
      await logWORMEvent({
        company_code: cc,
        operator_uid: authResult.uid || 'SYSTEM',
        actionType: 'UPDATE',
        targetModule: 'RankPermissionMatrix',
        targetId: cc,
        reason: 'RankPermissionMatrix 직급별 권한 매트릭스 업데이트',
        before_state: changesBefore ?? null,
        after_state: validMatrix,
      });
    } catch (e) {
      console.error('[WORM] RankPermissionMatrix update log failed:', e);
    }

    return NextResponse.json({ success: true, matrix: validMatrix });
  } catch (error: any) {
    return apiError(error);
  }
}
