import { FieldValue } from 'firebase-admin/firestore';
import {
  claimInTx,
  recordInTx,
  hashRequestBody,
  assertValidIdempotencyKey,
} from '@/lib/idempotency/claimKey';
import {
  getFiscalYearTrialBalance,
  evaluateYearCloseChecklist,
  buildClosingEntry,
  buildCarryforwardEntry,
  ChecklistFailedError,
  FiscalYearClosedError,
} from '@/lib/finance/yearClose';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { loadYearCloseContext } from './yearCloseCommon';
import { type YearCloseExecuteResult } from './types';

export interface ExecuteYearCloseOptions {
  company_code: string;
  year: number;
  uid: string;
  idempotencyKey: string;
  requestPayload?: unknown;
}

export async function executeYearClose(
  db: any,
  options: ExecuteYearCloseOptions
): Promise<YearCloseExecuteResult> {
  const { company_code, year, uid, idempotencyKey, requestPayload } = options;
  assertValidIdempotencyKey(idempotencyKey);
  const bodyHash = hashRequestBody(requestPayload || { year, close: true });

  const nowIso = new Date().toISOString();
  const companyRef = db.collection('Companies').doc(company_code);
  const closingEntryRef = companyRef.collection('JournalEntries').doc();
  const carryforwardEntryRef = companyRef.collection('JournalEntries').doc();
  const fiscalYearRef = companyRef.collection('FiscalYears').doc(String(year));

  let newlyClosed = false;

  const result = await db.runTransaction(async (tx: any) => {
    const claimRes = await claimInTx(tx, db, {
      cc: company_code,
      uid,
      scope: `year_close_${year}`,
      key: idempotencyKey,
      bodyHash,
    });

    if ('replay' in claimRes && claimRes.replay) {
      return claimRes.replay as YearCloseExecuteResult;
    }

    const claimRef = 'claim' in claimRes ? claimRes.claim : null;
    const curSnap = await tx.get(fiscalYearRef);
    if (curSnap.exists && curSnap.data()?.status === 'CLOSED') {
      throw new FiscalYearClosedError();
    }

    const ctx = await loadYearCloseContext(db, company_code, year);
    const tb = getFiscalYearTrialBalance(ctx.entries, ctx.range);
    const checklist = evaluateYearCloseChecklist({
      entries: ctx.entries,
      lockedMonths: ctx.lockedMonths,
      range: ctx.range,
      tb,
    });

    if (!checklist.can_start) {
      throw new ChecklistFailedError(checklist.blockers);
    }

    const closingRes = buildClosingEntry(tb, { year, endDate: ctx.range.endDate, uid });
    const carryforwardRes = buildCarryforwardEntry(tb, {
      nextYearStartDate: ctx.range.nextYearStartDate,
      netIncome: closingRes.netIncome,
      uid,
    });

    // 1. 손익대체전표 저장
    tx.set(closingEntryRef, {
      ...closingRes.entry,
      created_at: FieldValue.serverTimestamp(),
    });

    // 2. 이월전표 저장
    tx.set(carryforwardEntryRef, {
      ...carryforwardRes.entry,
      created_at: FieldValue.serverTimestamp(),
    });

    // 3. 12개월 회계 잠금 (AccountingLocks)
    for (const m of ctx.range.months) {
      const lockRef = companyRef.collection('AccountingLocks').doc(m);
      tx.set(
        lockRef,
        {
          locked: true,
          locked_at: nowIso,
          locked_by: uid,
          updated_at: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }

    // 4. FiscalYears 상태 CLOSED 갱신
    const existingHistory = curSnap.exists ? curSnap.data()?.reopen_history || [] : [];
    tx.set(
      fiscalYearRef,
      {
        status: 'CLOSED',
        checklist,
        closing_entry_ids: [closingEntryRef.id],
        carryforward_entry_id: carryforwardEntryRef.id,
        closed_at: nowIso,
        closed_by: uid,
        reopen_history: existingHistory,
        updated_at: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    const execResult: YearCloseExecuteResult = {
      success: true,
      year,
      status: 'CLOSED',
      closing_entry_ids: [closingEntryRef.id],
      carryforward_entry_id: carryforwardEntryRef.id,
      closed_at: nowIso,
    };

    if (claimRef) {
      recordInTx(tx, claimRef, { bodyHash, response: execResult });
    }

    newlyClosed = true;
    return execResult;
  });

  if (newlyClosed) {
    try {
      await logWORMEvent({
        company_code,
        operator_uid: uid,
        actionType: 'CREATE',
        targetModule: 'FiscalYears',
        targetId: String(year),
        reason: `${year}회계연도 결산 확정 (손익대체 및 기수이월 완료)`,
        after_state: { status: 'CLOSED', closed_at: nowIso },
      });
    } catch (auditErr: unknown) {
      console.error('[year-close execute WORM audit error]', auditErr);
    }
  }

  return result;
}
