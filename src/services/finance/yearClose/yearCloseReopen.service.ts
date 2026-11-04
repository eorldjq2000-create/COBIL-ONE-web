import { FieldValue } from 'firebase-admin/firestore';
import { toKstDateString } from '@/lib/kst';
import { buildReversalEntry } from '@/lib/finance/reversal';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { getFiscalYearRange, resolveFiscalYearStartMonth } from '@/lib/finance/yearClose';
import { type YearCloseReopenResult } from './types';

export interface ReopenYearCloseOptions {
  company_code: string;
  year: number;
  uid: string;
  reason: string;
  userData: Record<string, unknown>;
}

export async function reopenYearClose(
  db: any,
  options: ReopenYearCloseOptions
): Promise<YearCloseReopenResult> {
  const { company_code, year, uid, reason, userData } = options;

  const isMaster = userData.role === 'master' || Boolean(userData.is_master);
  if (!isMaster) {
    throw new Error('대표(master)만 결산 재오픈이 가능합니다.');
  }

  const trimmedReason = (reason || '').trim();
  if (!trimmedReason) {
    throw new Error('재오픈 사유는 필수입니다.');
  }

  const companyRef = db.collection('Companies').doc(company_code);
  const fiscalYearRef = companyRef.collection('FiscalYears').doc(String(year));

  const [companySnap, accountingSnap, fiscalDocSnap] = await Promise.all([
    companyRef.get(),
    companyRef.collection('config').doc('accounting').get(),
    fiscalYearRef.get(),
  ]);

  if (!fiscalDocSnap.exists || fiscalDocSnap.data()?.status !== 'CLOSED') {
    throw new Error('마감된 회계연도만 재오픈할 수 있습니다.');
  }

  const fiscalData = fiscalDocSnap.data() || {};
  const closingIds: string[] = Array.isArray(fiscalData.closing_entry_ids)
    ? fiscalData.closing_entry_ids
    : [];
  const carryforwardId: string | null = fiscalData.carryforward_entry_id || null;
  const targetEntryIds = [...closingIds, carryforwardId].filter(Boolean) as string[];

  const startMonth = resolveFiscalYearStartMonth(
    companySnap.exists ? companySnap.data() : null,
    accountingSnap.exists ? accountingSnap.data() : null
  );
  const range = getFiscalYearRange(year, startMonth);
  const lastMonth = range.months[11];

  const nowIso = new Date().toISOString();
  const nowKst = toKstDateString(new Date());

  const reversalIds: string[] = [];

  await db.runTransaction(async (tx: any) => {
    // 1. 역분개 대상 전표들 읽기
    const origSnaps = await Promise.all(
      targetEntryIds.map((id) =>
        tx.get(companyRef.collection('JournalEntries').doc(id))
      )
    );

    // 2. 역분개 전표 생성 및 커밋
    for (let i = 0; i < origSnaps.length; i++) {
      const snap = origSnaps[i];
      if (!snap || !snap.exists) continue;
      const targetId = targetEntryIds[i];
      const origId = snap.id || (snap as any).ref?.id || targetId;
      const rawData = typeof snap.data === 'function' ? snap.data() : snap;
      const origData = { ...rawData, id: origId };
      const reversal = buildReversalEntry(origData, {
        uid,
        date: nowKst,
        reason: `[결산 재오픈] ${trimmedReason}`,
      });
      const reversalRef = companyRef.collection('JournalEntries').doc();
      reversalIds.push(reversalRef.id);
      tx.set(reversalRef, {
        ...reversal,
        created_at: FieldValue.serverTimestamp(),
      });
    }

    // 3. 12월 잠금만 해제 (SPEC §3: 잠금 해제는 12월만, 나머지는 사용자가 월별 해제)
    const lastMonthLockRef = companyRef.collection('AccountingLocks').doc(lastMonth);
    tx.set(
      lastMonthLockRef,
      {
        locked: false,
        unlocked_at: nowIso,
        unlocked_by: uid,
        updated_at: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    // 4. FiscalYears 상태를 OPEN으로 변경하고 재오픈 이력 추가
    const existingHistory = fiscalData.reopen_history || [];
    const newHistory = [
      ...existingHistory,
      {
        at: nowIso,
        by: uid,
        reason: trimmedReason,
      },
    ];

    tx.set(
      fiscalYearRef,
      {
        status: 'OPEN',
        closed_at: null,
        closed_by: null,
        reopen_history: newHistory,
        updated_at: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  });

  try {
    await logWORMEvent({
      company_code,
      operator_uid: uid,
      actionType: 'UPDATE',
      targetModule: 'FiscalYears',
      targetId: String(year),
      reason: `결산 재오픈: ${trimmedReason}`,
      before_state: { status: 'CLOSED' },
      after_state: { status: 'OPEN', reopen_reason: trimmedReason },
    });
  } catch (auditErr: unknown) {
    console.error('[year-close reopen WORM audit error]', auditErr);
  }

  return {
    success: true,
    year,
    status: 'OPEN',
    reversal_entry_ids: reversalIds,
  };
}
