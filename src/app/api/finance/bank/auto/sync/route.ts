import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { buildBankProvider } from '@/lib/bank/providers/bankProviderFactory';
import { normalizeBankRow } from '@/lib/bank/bankRowNormalize';
import { mapCodefBankRow } from '@/lib/codef/codefBankMapper';
import {
  acquireSyncLockAndCheckLimit,
  releaseSyncLock,
  getConnectionDoc,
} from '@/lib/codef/codefConnectionStore';
import { toKstDateString } from '@/lib/kst';
import { requireCorpNum } from '@/lib/finance/requireCorpNum';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

function getDaysBetween(fromYmd: string, toYmd: string): number {
  const d1 = new Date(fromYmd.replace(/\D/g, '').replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3'));
  const d2 = new Date(toYmd.replace(/\D/g, '').replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3'));
  return Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));
}

export async function POST(req: NextRequest) {
  let lockAcquired = false;
  let cc = '';

  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData?.company_code) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }
    cc = auth.userData.company_code;
    const db = getAdminDb();
    const canWrite = auth.userData.role === 'master' || auth.userData.role === 'admin'
      || (await checkWritePermission(auth.uid, cc, 'canWriteFinance', db));
    if (!canWrite) return NextResponse.json({ error: '재무 작성 권한이 없습니다.' }, { status: 403 });

    const body = await req.json().catch(() => null);
    const { from, to, account_ids } = body || {};
    if (!from || !to) {
      return NextResponse.json({ error: '조회 시작일(from)과 종료일(to)은 필수입니다.' }, { status: 400 });
    }

    const daysDiff = getDaysBetween(String(from), String(to));
    if (daysDiff < 0) {
      return NextResponse.json({ error: '시작일이 종료일보다 늦을 수 없습니다.' }, { status: 400 });
    }
    if (daysDiff > 92) {
      return NextResponse.json({ error: '조회 기간은 최대 92일(약 3개월)까지 가능합니다.', code: 'PERIOD_EXCEEDED' }, { status: 400 });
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

    const connDoc = await getConnectionDoc(cc, db);
    if (!connDoc || !connDoc.accounts || connDoc.accounts.length === 0) {
      return NextResponse.json({ error: '연결된 은행 계좌가 없습니다.', code: 'NOT_CONNECTED' }, { status: 404 });
    }

    const corpNum = requireCorpNum(compData);
    if (!corpNum) {
      return NextResponse.json({ error: '유효한 사업자등록번호가 필요합니다.', code: 'BIZ_NO_REQUIRED' }, { status: 400 });
    }

    const todayKst = toKstDateString();
    await acquireSyncLockAndCheckLimit(cc, 20, todayKst, db);
    lockAcquired = true;

    const provider = providerRes.provider;

    let fetched = 0;
    let inserted = 0;
    let duplicates = 0;
    const txCol = db.collection(`Companies/${cc}/BankTransactions`);
    const fpMap = new Map<string, number>();

    const targetAccounts = (connDoc.accounts || []).filter((a) => a.kind === 'BANK');
    for (const acc of targetAccounts) {
      const jobRes = await provider.requestJob({
        corpNum,
        bankCode: acc.organization,
        accountNo: acc.account_no || (acc as any).accountNo || '',
        from: String(from),
        to: String(to),
      });

      if (!jobRes.ok || !jobRes.jobId) continue;
      const searchRes = await provider.search({ jobId: jobRes.jobId, corpNum });
      if (!searchRes.ok) continue;

      fetched += searchRes.transactions.length;

      for (let i = 0; i < searchRes.transactions.length; i++) {
        const rawTx = searchRes.transactions[i];
        const normalizedInput = rawTx.raw ? mapCodefBankRow(rawTx.raw) : {
          '거래일시': rawTx.time ? `${rawTx.date} ${rawTx.time}` : rawTx.date,
          '적요': rawTx.summary,
          '입금액': rawTx.deposit,
          '출금액': rawTx.withdrawal,
          '잔액': rawTx.balance,
        };

        const norm = normalizeBankRow(acc.organization, normalizedInput, i, fpMap);
        if (!norm.valid || !norm.row) continue;

        const docRef = txCol.doc(norm.row.id);
        const existing = await docRef.get();
        if (existing.exists) {
          duplicates += 1;
        } else {
          inserted += 1;
          await docRef.set({
            ...norm.row,
            source: 'AUTO',
            organization: acc.organization,
            account_id: (account_ids && account_ids[0]) || acc.organization,
            created_at: new Date().toISOString(),
          });
        }
      }
    }

    await releaseSyncLock(cc, {
      last_sync: {
        started_at: new Date().toISOString(),
        finished_at: new Date().toISOString(),
        status: 'OK',
        range: { start: String(from), end: String(to) },
        written: inserted,
        skipped: duplicates,
      },
      last_success_end: String(to).replace(/\D/g, ''),
    }, db);
    lockAcquired = false;

    return NextResponse.json({
      success: true,
      fetched,
      inserted,
      duplicates,
    });
  } catch (error: unknown) {
    if (lockAcquired && cc) {
      const db = getAdminDb();
      await releaseSyncLock(cc, {}, db).catch(() => {});
    }
    return apiError(error, '은행 거래내역 동기화 중 오류가 발생했습니다.');
  }
}
