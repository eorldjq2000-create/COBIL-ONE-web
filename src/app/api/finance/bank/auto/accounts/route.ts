import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { maskAccountNumber } from '@/app/api/finance/bank/accounts/route';

export const dynamic = 'force-dynamic';

export async function PUT(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData?.company_code) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }
    const cc = auth.userData.company_code;
    const db = getAdminDb();
    const canWrite = auth.userData.role === 'master' || auth.userData.role === 'admin'
      || (await checkWritePermission(auth.uid, cc, 'canWriteFinance', db));
    if (!canWrite) return NextResponse.json({ error: '재무 작성 권한이 없습니다.' }, { status: 403 });

    const body = await req.json().catch(() => null);
    const { accountId, organization, accountNo, enabled } = body || {};
    if (!accountId) {
      return NextResponse.json({ error: 'accountId는 필수입니다.' }, { status: 400 });
    }

    const docRef = db.doc(`Companies/${cc}/BankAccounts/${accountId}`);
    const snap = await docRef.get();
    if (!snap.exists) {
      return NextResponse.json({ error: '존재하지 않는 계좌입니다.' }, { status: 404 });
    }

    const autoMapping = {
      provider: 'POPBILL',
      organization: organization || '',
      account_masked: maskAccountNumber(accountNo || ''),
      enabled: enabled ?? true,
      updated_at: new Date().toISOString(),
    };

    await docRef.set({ auto: autoMapping, codef: autoMapping }, { merge: true });

    return NextResponse.json({ success: true, mapping: autoMapping });
  } catch (error: unknown) {
    return apiError(error, '계좌 매핑 중 오류가 발생했습니다.');
  }
}
