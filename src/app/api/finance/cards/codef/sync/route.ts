import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { adminDb } from '@/lib/firebaseAdmin';
import { FieldValue } from 'firebase-admin/firestore';
import { getCodefConfig, isCodefCardEnabledFor, isKillSwitchActive } from '@/lib/codef/codefConfig';
import { codefRequest, CodefError } from '@/lib/codef/codefClient';
import {
  getConnectionDoc, decryptConnectedId, acquireSyncLockAndCheckLimit,
  releaseSyncLock, validateDataKey, CodefLastSync,
} from '@/lib/codef/codefConnectionStore';
import { mapCodefApprovalRows, getCodefUpdatePayload } from '@/lib/codef/codefCardMapper';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { toKstDateString } from '@/lib/kst';
import { rankLevelOf } from '@/utils/permissions/viewPermissions';

export const maxDuration = 300;

function checkPerm(userData: any): boolean {
  if (!userData) return false;
  if (userData.role === 'master' || userData.role === 'admin') return true;
  return rankLevelOf(userData) >= 7;
}

function getDaysBeforeDateString(baseYmd: string, days: number): string {
  const d = new Date(Date.UTC(Number(baseYmd.slice(0, 4)), Number(baseYmd.slice(4, 6)) - 1, Number(baseYmd.slice(6, 8))));
  d.setUTCDate(d.getUTCDate() - days);
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
}

export async function POST(req: NextRequest) {
  const startedAt = new Date().toISOString();
  let cc = '';
  let lockAcquired = false;
  let idemRef: any = null;

  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    if (!checkPerm(auth.userData)) return NextResponse.json({ error: 'FORBIDDEN', message: '접근 권한이 없습니다.' }, { status: 403 });

    cc = auth.userData.company_code;
    let body: any = {};
    try { body = await req.json(); } catch { body = {}; }
    if (body.company_code && body.company_code !== cc) return NextResponse.json({ error: 'FORBIDDEN', message: '회사 코드가 일치하지 않습니다.' }, { status: 403 });

    // Item 4: 멱등 키 형식 검증(영숫자·하이픈 8~64자) 및 회사 하위 경로 조회
    const idempotencyKey = body.idempotencyKey;
    if (idempotencyKey !== undefined && idempotencyKey !== null) {
      if (typeof idempotencyKey !== 'string' || !/^[a-zA-Z0-9-]{8,64}$/.test(idempotencyKey)) {
        return NextResponse.json({ error: 'INVALID_IDEMPOTENCY_KEY', message: '멱등 키 형식이 올바르지 않습니다 (8~64자 영숫자 및 하이픈).' }, { status: 400 });
      }
      idemRef = adminDb.collection('Companies').doc(cc).collection('IdempotencyKeys').doc(idempotencyKey);
      const idemSnap = await idemRef.get();
      if (idemSnap?.exists) {
        const d = idemSnap.data();
        if (d?.response) return NextResponse.json(d.response, { status: d.httpStatus || 200 });
      }
    }

    // 게이트 검사 (Item 1, 2, 5: 키 검증·복호화가 잠금·카운트 증가보다 먼저)
    if (await isKillSwitchActive()) return NextResponse.json({ error: 'SERVICE_UNAVAILABLE', message: '카드사 자동 수집 점검 중입니다.' }, { status: 503 });
    if (!(await isCodefCardEnabledFor(cc))) return NextResponse.json({ error: 'FORBIDDEN', message: '카드사 자동 수집이 비활성화되어 있습니다.' }, { status: 403 });

    const config = await getCodefConfig();
    if (!config.clientId || !config.clientSecret) return NextResponse.json({ error: 'SERVICE_UNAVAILABLE', message: '자동 수집 설정이 준비되지 않았습니다.' }, { status: 503 });

    validateDataKey();

    const connDoc = await getConnectionDoc(cc);
    if (!connDoc || !connDoc.accounts || connDoc.accounts.length === 0) return NextResponse.json({ error: 'CODEF_NOT_CONNECTED', message: '연결된 카드사 계정이 없습니다.' }, { status: 404 });
    if (connDoc.env !== config.env) return NextResponse.json({ error: 'CODEF_RECONNECT_REQUIRED', message: '카드사 연결 환경이 변경되었습니다. 재연결해 주세요.' }, { status: 409 });

    const connectedId = decryptConnectedId(connDoc.connected_id_enc);

    // 게이트 통과 후 lock 및 카운트 증가
    const todayKst = toKstDateString();
    const { connection: lockedConn } = await acquireSyncLockAndCheckLimit(cc, config.dailySyncLimit, todayKst);
    lockAcquired = true;

    // Item 4: 게이트 통과 뒤 멱등 키 기록
    if (idemRef) {
      await idemRef.set({ created_at: new Date().toISOString(), status: 'PROCESSING', company_code: cc });
    }

    const endDate = todayKst.replace(/-/g, '');
    const startDate = lockedConn.last_success_end && /^\d{8}$/.test(lockedConn.last_success_end)
      ? getDaysBeforeDateString(lockedConn.last_success_end, 3)
      : getDaysBeforeDateString(endDate, 30);

    let totalWritten = 0; let totalUpdated = 0; let totalSkipped = 0; let successOrgCount = 0;
    const errors: Array<{ organization: string; code: string; message: string }> = [];
    const transactionIds: string[] = [];
    const txCollectionRef = adminDb.collection('Companies').doc(cc).collection('CardTransactions');

    for (const account of lockedConn.accounts) {
      try {
        const res = await codefRequest('/v1/kr/card/b/account/approval-list', {
          organization: account.organization, connectedId, startDate, endDate, inquiryType: '1', memberStoreInfoType: '3', orderBy: '0',
        }, config);

        if (res.result?.transactionId) transactionIds.push(res.result.transactionId);

        const list: any[] = Array.isArray(res.data) ? res.data : (Array.isArray(res.data?.approvalList) ? res.data.approvalList : []);
        const { transactions: mappedItems, skippedCount } = mapCodefApprovalRows(list, account.organization, auth.uid);
        totalSkipped += skippedCount;

        for (let i = 0; i < mappedItems.length; i += 100) {
          const chunk = mappedItems.slice(i, i + 100);
          const [docSnaps, legacySnaps] = await Promise.all([
            adminDb.getAll(...chunk.map((m) => txCollectionRef.doc(m.id))),
            adminDb.getAll(...chunk.map((m) => txCollectionRef.doc(m.legacy_hash))),
          ]);

          const batch = adminDb.batch();
          const syncedTimestamp = FieldValue.serverTimestamp();
          chunk.forEach((mapped, idx) => {
            if (legacySnaps[idx].exists) { totalSkipped += 1; return; }
            if (docSnaps[idx].exists) {
              batch.update(txCollectionRef.doc(mapped.id), getCodefUpdatePayload(mapped, syncedTimestamp));
              totalUpdated += 1;
            } else {
              batch.set(txCollectionRef.doc(mapped.id), { ...mapped, created_at: FieldValue.serverTimestamp(), synced_at: syncedTimestamp });
              totalWritten += 1;
            }
          });
          await batch.commit();
        }
        successOrgCount += 1;
      } catch (orgErr: any) {
        errors.push({ organization: account.organization, code: orgErr?.code || 'CODEF_UPSTREAM', message: '카드사 승인내역 조회 실패' });
      }
    }

    const finishedAt = new Date().toISOString();
    const status: 'OK' | 'PARTIAL' | 'ERROR' = errors.length === 0 ? 'OK' : (successOrgCount > 0 ? 'PARTIAL' : 'ERROR');
    const lastSync: CodefLastSync = {
      started_at: startedAt, finished_at: finishedAt, status, range: { start: startDate, end: endDate },
      written: totalWritten, skipped: totalSkipped, ...(errors.length > 0 ? { error_code: errors[0].code } : {}),
    };
    await releaseSyncLock(cc, { last_sync: lastSync, ...(successOrgCount > 0 ? { last_success_end: endDate } : {}) });
    lockAcquired = false;

    const finalResponse = { status, written: totalWritten, updated: totalUpdated, skipped: totalSkipped, errors };

    if (idemRef) {
      await idemRef.update({ status: 'COMPLETED', response: finalResponse, httpStatus: 200, finished_at: finishedAt });
    }

    try {
      await logWORMEvent({
        company_code: cc, operator_uid: auth.uid, actionType: 'UPDATE', targetModule: 'finance.cards.codef', targetId: 'sync',
        after_state: { ...finalResponse, transactionIds },
      });
    } catch { console.error('[codef] Audit log error'); }

    return NextResponse.json(finalResponse, { status: 200 });
  } catch (err: unknown) {
    if (lockAcquired && cc) {
      try {
        await releaseSyncLock(cc, {
          last_sync: { started_at: startedAt, finished_at: new Date().toISOString(), status: 'ERROR', range: { start: '', end: '' }, written: 0, skipped: 0, error_code: (err as any)?.code || 'CODEF_UPSTREAM' },
        });
      } catch { /* ignore */ }
    }

    const errCode = (err as any)?.code || 'CODEF_UPSTREAM';
    const errStatus = (err as any)?.status || 500;
    const errPayload = { error: errCode, message: '카드사 승인내역 동기화에 실패했습니다.' };

    if (idemRef) {
      try {
        await idemRef.update({ status: 'FAILED', response: errPayload, httpStatus: errStatus, failed_at: new Date().toISOString() });
      } catch { /* ignore */ }
    }

    if (err instanceof CodefError) return NextResponse.json(errPayload, { status: err.status });
    return NextResponse.json({ error: 'CODEF_UPSTREAM', message: '동기화 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' }, { status: 500 });
  }
}
