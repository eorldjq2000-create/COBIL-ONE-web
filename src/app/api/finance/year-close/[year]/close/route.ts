import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';
import { apiError } from '@/lib/apiErrorResponse';
import {
  executeYearClose,
  parseYearParam,
  ChecklistFailedError,
  FiscalYearClosedError,
  FiscalYearUnbalancedError,
} from '@/services/finance/yearClose';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ year: string }> }
) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }

    const { uid, userData } = authResult;
    const cc = userData.company_code as string;
    const role = (userData.role as string) || 'member';

    const entitlement = await checkModuleEntitlement(cc, 'finance', role);
    if (!entitlement.allowed) {
      return NextResponse.json(
        { error: entitlement.reason || '재무 모듈 구독이 필요합니다.' },
        { status: 403 }
      );
    }

    const db = getAdminDb();
    const isMasterOrAdmin = role === 'master' || role === 'admin' || Boolean(userData.is_master);
    const canWrite = isMasterOrAdmin || (await checkWritePermission(uid, cc, 'canWriteFinance', db));
    if (!canWrite || !isMasterOrAdmin) {
      return NextResponse.json(
        { error: '결산 확정 권한이 없습니다 (본사 대표 또는 관리자 전용).' },
        { status: 403 }
      );
    }

    const { year: yearParam } = await context.params;
    let year: number;
    try {
      year = parseYearParam(yearParam);
    } catch {
      return NextResponse.json(
        { error: '유효한 회계연도(YYYY)가 필요합니다.' },
        { status: 400 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const headerKey = req.headers.get('x-idempotency-key');
    const idempotencyKey =
      (typeof headerKey === 'string' && headerKey.trim()) ||
      (typeof body.idempotency_key === 'string' && body.idempotency_key.trim()) ||
      (typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()) ||
      '';

    if (!idempotencyKey) {
      return NextResponse.json(
        { error: '멱등키(x-idempotency-key)가 필요합니다.' },
        { status: 400 }
      );
    }

    const result = await executeYearClose(db, {
      company_code: cc,
      year,
      uid,
      idempotencyKey,
      requestPayload: body,
    });

    return NextResponse.json(result);
  } catch (err: unknown) {
    if (err instanceof ChecklistFailedError) {
      return NextResponse.json(
        { error: 'CHECKLIST_FAILED', code: 'CHECKLIST_FAILED', blockers: err.blockers },
        { status: 409 }
      );
    }
    if (err instanceof FiscalYearClosedError) {
      return NextResponse.json(
        { error: 'ALREADY_CLOSED', code: 'ALREADY_CLOSED' },
        { status: 409 }
      );
    }
    if (err instanceof FiscalYearUnbalancedError) {
      return NextResponse.json(
        { error: 'UNBALANCED', code: 'UNBALANCED', diff: err.diff },
        { status: 409 }
      );
    }
    return apiError(err);
  }
}
