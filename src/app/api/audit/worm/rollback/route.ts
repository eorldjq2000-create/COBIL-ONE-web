export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { executeWormRollback } from '@/lib/audit/wormRollbackEngine';
import { apiError } from '@/lib/apiErrorResponse';

// POST /api/audit/worm/rollback - WORM 감사로그 기반 원자적 데이터 롤백/복원 API
export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code, uid, user_name, role, custom_permissions } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    // RBAC: 마스터 또는 admin / canRollbackWORM 소유자만 실행 가능
    const isAuthorized =
      role === 'master' ||
      role === 'admin' ||
      (custom_permissions as Record<string, unknown> | undefined)?.canRollbackWORM === true;

    if (!isAuthorized) {
      return NextResponse.json(
        { error: '🚨 [보안 거부] WORM 감사로그 기반 데이터 복원 권한이 없습니다. (최고관리자 전용)' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { docPath, targetEventId, reason = '관리자 승인 하에 이전 정상 데이터로 원복' } = body;

    if (!docPath) {
      return NextResponse.json({ error: '복원 대상 문서 경로(docPath)는 필수입니다.' }, { status: 400 });
    }

    // 타사 문서 롤백 시도 및 경로 탐색 방어
    if (docPath.includes('..') || docPath.includes('//')) {
      return NextResponse.json({ error: '🚨 [보안 거부] 유효하지 않은 문서 경로입니다.' }, { status: 400 });
    }

    const prefix = `Companies/${company_code}/`;
    if (!(docPath === `Companies/${company_code}` || docPath.startsWith(prefix))) {
      return NextResponse.json({ error: '🚨 [보안 거부] 타사 데이터는 복원할 수 없습니다.' }, { status: 403 });
    }

    const rollbackResult = await executeWormRollback({
      company_code: company_code,
      docPath,
      targetEventId,
      operatorUid: String(uid || ''),
      operatorName: String(user_name || '관리자'),
      reason,
    });

    return NextResponse.json({
      ...rollbackResult,
    });
  } catch (error: any) {
    return apiError(error);
  }
}
