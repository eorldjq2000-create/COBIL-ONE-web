import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { apiError } from '@/lib/apiErrorResponse';

export const ALLOWED_MODULE_IDS = [
  'core',
  'scm',
  'production',
  'sales',
  'finance',
  'hr',
  'approval',
] as const;

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }

    const { company_code, role, rank } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 400 });
    }

    // 권한 검증: master 또는 대표·이사
    const userRole = (role || '').toLowerCase();
    const userRank = (rank || '').toUpperCase();
    const isMasterOrAdmin = userRole === 'master' || userRole === 'admin';
    const isExecutive = ['대표', '대표이사', '이사', 'CEO', 'MASTER'].includes(userRank);

    if (!isMasterOrAdmin && !isExecutive) {
      return NextResponse.json(
        { error: '권한이 없습니다. (master 또는 대표/이사만 승인 가능)' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { moduleId } = body;

    if (!moduleId || !ALLOWED_MODULE_IDS.includes(moduleId as any)) {
      return NextResponse.json(
        { error: '유효하지 않은 모듈 ID입니다.' },
        { status: 400 }
      );
    }

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);

    await companyRef.update({
      [`activeModules.${moduleId}.hasConfirmedUsage`]: true,
      [`activeModules.${moduleId}.usageConfirmedAt`]: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ success: true, moduleId });
  } catch (error: any) {
    return apiError(error);
  }
}
