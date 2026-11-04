import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { SettleImportSchema } from '@/lib/trade/imports/importSchemas';
import { settleImportPayment } from '@/services/trade/imports/importSettleService';
import { AccountingMonthLockedError } from '@/lib/finance/monthLock';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }
    const { uid, userData } = auth;
    const company_code = userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'No company associated' }, { status: 400 });
    }

    const role = userData.role || 'user';
    const isMasterOrAdmin = role === 'master' || role === 'admin';
    if (!isMasterOrAdmin) {
      const adminDb = getAdminDb();
      const hasFinance = await checkWritePermission(uid, company_code, 'canWriteFinance', adminDb);
      if (!hasFinance) {
        return NextResponse.json({ error: '외화 결제 권한이 없습니다. (권한: canWriteFinance)' }, { status: 403 });
      }
    }

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const parsed = SettleImportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: '유효하지 않은 결제 데이터입니다.', details: parsed.error.issues }, { status: 400 });
    }

    const result = await settleImportPayment(
      company_code,
      id,
      uid,
      {
        ...parsed.data,
        branch_uid: userData.branch || null,
      }
    );

    return NextResponse.json({ success: true, ...result });
  } catch (error: unknown) {
    if (error instanceof AccountingMonthLockedError || (error as any)?.code === 'ACCOUNTING_MONTH_LOCKED') {
      const lockedMonth = (error as any)?.month || '해당 월';
      return NextResponse.json({ error: `${lockedMonth}은 회계 마감된 달입니다.`, code: 'ACCOUNTING_MONTH_LOCKED' }, { status: 409 });
    }
    if ((error as any)?.code === 'INVALID_STATUS_TRANSITION') {
      return NextResponse.json({ error: '입고 완료 상태에서만 결제할 수 있습니다.', code: 'INVALID_STATUS_TRANSITION' }, { status: 400 });
    }
    return apiError(error, '외화 결제 정산 중 오류가 발생했습니다.', 500);
  }
}
