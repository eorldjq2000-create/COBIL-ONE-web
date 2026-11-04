import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import {
  reopenYearClose,
  parseYearParam,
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

    const isMaster = role === 'master' || Boolean(userData.is_master);
    if (!isMaster) {
      return NextResponse.json(
        { error: '대표(master)만 결산 재오픈이 가능합니다.' },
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
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (!reason) {
      return NextResponse.json(
        { error: '재오픈 사유는 필수입니다.' },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const result = await reopenYearClose(db, {
      company_code: cc,
      year,
      uid,
      reason,
      userData,
    });

    return NextResponse.json(result);
  } catch (err: unknown) {
    return apiError(err);
  }
}
