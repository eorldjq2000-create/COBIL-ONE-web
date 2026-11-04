import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { buildBankProvider } from '@/lib/bank/providers/bankProviderFactory';
import { getConnectionDoc, saveConnectionAccount, removeConnectionAccount } from '@/lib/codef/codefConnectionStore';
import { maskAccountNumber } from '@/app/api/finance/bank/accounts/route';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData?.company_code) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }
    const cc = auth.userData.company_code;
    const db = getAdminDb();
    const canView = auth.userData.role === 'master' || auth.userData.role === 'admin'
      || (await checkViewPermission(auth.uid, cc, 'canViewFinance', db, auth.userData));
    if (!canView) return NextResponse.json({ error: '접근 권한이 없습니다.' }, { status: 403 });

    const connDoc = await getConnectionDoc(cc, db);
    const bankAccounts = (connDoc?.accounts || [])
      .filter((a) => a.kind === 'BANK')
      .map((a) => ({
        organization: a.organization,
        account_masked: maskAccountNumber(a.organization),
        connected_at: a.connected_at,
      }));

    const providerRes = await buildBankProvider({ db, env: process.env });
    const configured = providerRes.ok;

    return NextResponse.json({
      success: true,
      enabled: configured,
      connected: bankAccounts.length > 0,
      accounts: bankAccounts,
      lastSync: connDoc?.last_sync || null,
    });
  } catch (error: unknown) {
    return apiError(error, '은행 연결 상태 조회 중 오류가 발생했습니다.');
  }
}

export async function POST(req: NextRequest) {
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
    const { organization, accountNo, alias, password, certPassword } = body || {};
    if (!organization || !accountNo) {
      return NextResponse.json({ error: '기관코드와 계좌번호는 필수입니다.' }, { status: 400 });
    }

    const compSnap = await db.doc(`Companies/${cc}`).get();
    const compData = compSnap.exists ? compSnap.data() : null;
    const isAddonActive = compData?.activeModules?.addon_bank?.status === 'ACTIVE'
      || compData?.bank_auto_enabled === true;
    if (!isAddonActive && process.env.VERCEL_ENV === 'production') {
      return NextResponse.json({ error: '은행 계좌 자동 수집 옵션 구독이 필요합니다.', code: 'ADDON_REQUIRED' }, { status: 403 });
    }

    const providerRes = await buildBankProvider({ db, env: process.env });
    if (!providerRes.ok) {
      return NextResponse.json({ error: '은행 수집 공급자가 설정되지 않았습니다.', code: 'PROVIDER_NOT_CONFIGURED' }, { status: 409 });
    }

    const corpNumRaw = compData?.biz_no || compData?.businessNumber || '1234567890';
    const corpNum = String(corpNumRaw).replace(/\D/g, '').slice(0, 10);

    const regResult = await providerRes.provider.registerAccount({
      corpNum,
      bankCode: organization,
      accountNo: String(accountNo).trim(),
      password,
      certPassword,
      alias,
    });

    if (!regResult.ok) {
      return NextResponse.json({ error: regResult.message || '계좌 등록에 실패했습니다.', code: regResult.code }, { status: 400 });
    }

    // 비밀번호 메모리 즉시 폐기 및 DB 미저장
    await saveConnectionAccount(
      cc,
      {
        organization,
        kind: 'BANK',
        login_type: '1',
        connected_at: new Date().toISOString(),
        connected_by: auth.uid,
      },
      'bank-connected',
      'production',
      db
    );

    return NextResponse.json({ success: true, message: '은행 계좌가 성공적으로 연결되었습니다.' });
  } catch (error: unknown) {
    return apiError(error, '은행 계좌 연결 중 오류가 발생했습니다.');
  }
}

export async function DELETE(req: NextRequest) {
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

    const { searchParams } = new URL(req.url);
    const org = searchParams.get('organization');
    if (!org) return NextResponse.json({ error: '기관코드(organization)는 필수입니다.' }, { status: 400 });

    const providerRes = await buildBankProvider({ db, env: process.env });
    if (providerRes.ok) {
      const compSnap = await db.doc(`Companies/${cc}`).get();
      const compData = compSnap.exists ? compSnap.data() : null;
      const corpNum = String(compData?.biz_no || '1234567890').replace(/\D/g, '').slice(0, 10);
      await providerRes.provider.closeAccount({ corpNum, bankCode: org, accountNo: '' }).catch(() => {});
    }

    await removeConnectionAccount(cc, org, db, 'BANK');
    return NextResponse.json({ success: true, message: '은행 계좌 연결이 해제되었습니다.' });
  } catch (error: unknown) {
    return apiError(error, '은행 계좌 연결 해제 중 오류가 발생했습니다.');
  }
}
