// 서버 전용 — 정발행 2단계 쓰기(예약 트랜잭션 → 공급자 호출 → 결과 트랜잭션)
import { canSeeDoc } from '@/lib/branch/branchScope';
import type { CandidateInvoiceDocument } from '../duplicates';
import type { IssueResult } from '../provider';
import { TaxFlowError, type TaxFlowCode } from './errors';
import { checkIdem, idemDone, idemRef, idemStart, replayOutcome } from './idempotency';
import { duplicateIds, issueOutcome, planIssueStart, type IssueStartPlan } from './issuePlan';
import { buyerSnapshot, supplierFromCompany, type BuyerInput } from './snapshots';
import { invoiceRefs, providerLabel, type FlowActor, type FlowDeps, type StoredOutcome } from './types';
import { ALLOWED_ISSUE_STATE_TRANSITIONS } from '../providerState';
import {
  checkTaxInvoiceTokenBalance,
  reserveTaxInvoiceTokenLockInTx,
  completeTaxInvoiceTokenLock,
  refundTaxInvoiceTokenLock,
  type ReserveTaxInvoiceTokenResult,
} from '@/services/tokens/tokenConsumers';

/** 발행 결과 반영 가능 여부 — 조회가 먼저 UNKNOWN 으로 바꿨어도 같은 관리번호면 단조 전이 안에서 반영 */
export function canRecord(current: unknown, next: unknown): boolean {
  if (current !== 'PENDING' && current !== 'UNKNOWN' && current !== 'UNKNOWN_REVIEW') return false;
  return (ALLOWED_ISSUE_STATE_TRANSITIONS[current] ?? []).includes(String(next));
}

export interface IssueInput {
  invoiceId: string;
  key: string;
  buyer: BuyerInput | null;
  itemName: string;
  confirmDuplicate: boolean;
}

/** 발행 예약 patch — 관리번호·사본·PENDING 을 먼저 남긴다 */
export function startPatch(deps: FlowDeps, actor: FlowActor, plan: IssueStartPlan, supplier: unknown) {
  return {
    provider: providerLabel(deps.mode),
    provider_env: deps.mode,
    mgt_key: plan.mgtKey,
    mgt_key_type: 'SELL',
    issue_type: plan.isModify ? 'MODIFY' : 'NORMAL',
    issue_state: 'PENDING',
    issue_attempt: plan.attempt,
    issue_started_at_ms: deps.nowMs(),
    issue_started_by: actor.uid,
    issue_window: plan.window,
    issue_error: null,
    write_date: plan.writeDate,
    items: plan.items,
    buyer_snapshot: plan.buyer,
    supplier_snapshot: supplier,
    nts_sync_due: true,
    updated_at: deps.serverTimestamp(),
  };
}

export async function loadIssueHolidays(deps: FlowDeps): Promise<string[]> {
  const year = Number(deps.todayKst().slice(0, 4));
  try {
    return await deps.loadHolidays([year - 1, year]);
  } catch {
    return [];
  }
}

export async function issueInvoice(deps: FlowDeps, actor: FlowActor, input: IssueInput) {
  // TI-TOKEN-1: 발행 전 토큰 잔액 사전 확인 (부족 시 409 INSUFFICIENT_TOKENS)
  const balanceCheck = await checkTaxInvoiceTokenBalance(deps.db, actor.cc);
  if (!balanceCheck.ok) {
    throw new TaxFlowError('INSUFFICIENT_TOKENS', {
      balance: balanceCheck.balance,
      required: balanceCheck.required,
    });
  }

  const { companyRef, invRef } = invoiceRefs(deps.db, actor.cc, input.invoiceId);
  const idem = idemRef(deps.db, actor.cc, 'issue', input.key);
  const holidays = await loadIssueHolidays(deps);
  const buyer = input.buyer ? buyerSnapshot(input.buyer) : null;
  const today = deps.todayKst();

  const started = await deps.db.runTransaction(async (tx: any) => {
    const replay = checkIdem(await tx.get(idem), 'issue', input.invoiceId);
    if (replay) return { replay };

    const invSnap = await tx.get(invRef);
    if (!invSnap.exists) throw new TaxFlowError('INVOICE_NOT_FOUND');
    const doc = invSnap.data() as Record<string, unknown>;
    if (!canSeeDoc(actor.userData, actor.branchSwitch, doc, actor.uid)) throw new TaxFlowError('BRANCH_FORBIDDEN');
    const companySnap = await tx.get(companyRef);
    const supplier = supplierFromCompany(companySnap.exists ? companySnap.data() : undefined);
    const plan = planIssueStart({
      invoiceId: input.invoiceId, doc, today, holidays, buyer, supplier, itemName: input.itemName,
    });

    let dupConfirm: Record<string, unknown> = {};
    if (!plan.isModify) {
      const dupQuery = companyRef.collection('TaxInvoices').where('write_date', '==', plan.writeDate);
      const dupSnap = await tx.get(typeof dupQuery.limit === 'function' ? dupQuery.limit(200) : dupQuery);
      const candidates: CandidateInvoiceDocument[] = dupSnap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
      const ids = duplicateIds(input.invoiceId, plan, doc.supply_amount as number, candidates);
      if (ids.length > 0 && !input.confirmDuplicate) throw new TaxFlowError('DUPLICATE_SUSPECTED', { ids });
      if (ids.length > 0) dupConfirm = { no_dup_confirmed_by: actor.uid, no_dup_confirmed_at: deps.serverTimestamp() };
    }

    // 모든 조회가 끝난 후 토큰 예약 (Firestore 트랜잭션 읽기-쓰기 순서 준수)
    // TI-TOKEN-2: 발행 시작 트랜잭션에서 토큰 예약 (단가 0은 예약 생략)
    let tokenReservation: ReserveTaxInvoiceTokenResult | null = null;
    if (balanceCheck.required > 0) {
      try {
        tokenReservation = await reserveTaxInvoiceTokenLockInTx(tx, deps.db, actor.cc, {
          invoiceId: input.invoiceId,
          attempt: plan.attempt,
          uid: actor.uid,
          tokens: balanceCheck.required,
        });
      } catch (tokenErr: any) {
        if (tokenErr?.code === 'INSUFFICIENT_TOKENS' || tokenErr?.message?.includes('Insufficient')) {
          throw new TaxFlowError('INSUFFICIENT_TOKENS', {
            balance: tokenErr.balance ?? 0,
            required: balanceCheck.required,
          });
        }
        throw tokenErr;
      }
    }

    tx.update(invRef, {
      ...startPatch(deps, actor, plan, supplier),
      ...(tokenReservation?.idempotencyKey ? { token_lock_key: tokenReservation.idempotencyKey } : {}),
      ...dupConfirm,
    });
    tx.set(idem, idemStart('issue', input.invoiceId, actor.uid, deps.serverTimestamp()));
    return { plan, supplier, tokenReservation };
  });

  if ('replay' in started && started.replay) return replayOutcome(started.replay);
  const { plan, supplier, tokenReservation } = started as {
    plan: IssueStartPlan;
    supplier: { corp_num: string };
    tokenReservation: ReserveTaxInvoiceTokenResult | null;
  };
  const lockKey = tokenReservation?.idempotencyKey;
  let outcome: StoredOutcome;
  try {
    outcome = await callAndRecord(deps, actor.cc, input.invoiceId, plan, supplier.corp_num, idem);
  } catch (callErr) {
    // AUDFIXB 7: 공급자 호출 뒤 기록 예외 시 환원 금지 (무료 발행 방지). 예약을 유지하고 UNKNOWN 으로 취급.
    throw new TaxFlowError('PROVIDER_RESULT_UNKNOWN', {
      invoice_id: input.invoiceId,
      issue_state: 'UNKNOWN',
      message: '공급자 호출 또는 결과 기록 중 예외가 발생하여 결과 불명(UNKNOWN)으로 처리되었습니다.',
    });
  }

  if (lockKey) {
    if (outcome.ok) {
      // 1. ISSUED 면 확정
      await completeTaxInvoiceTokenLock(deps.db, actor.cc, lockKey);
    } else if (outcome.code === 'PROVIDER_RESULT_UNKNOWN' || outcome.detail?.issue_state === 'UNKNOWN') {
      // 2. UNKNOWN 이면 예약 유지
    } else {
      // 3. 확실한 실패면 환원 (환원 throw 는 FAILED 로 묶지 말고 예약을 남겨 재시도한다)
      try {
        await refundTaxInvoiceTokenLock(deps.db, actor.cc, lockKey, {
          description: '전자세금계산서 발행 실패 환원',
          keyStatus: 'FAILED',
        });
      } catch (refundErr) {
        console.error('Failed to refund tax invoice token lock on failure:', refundErr);
      }
    }
  }

  if (!outcome.ok) throw new TaxFlowError(outcome.code as TaxFlowCode, outcome.detail);
  return outcome.body;
}

/** 공급자 호출 후 같은 관리번호일 때만 결과를 반영한다. 예외는 결과 불명으로 본다 */
export async function callAndRecord(
  deps: FlowDeps,
  cc: string,
  invoiceId: string,
  plan: IssueStartPlan,
  corpNum: string,
  idem: unknown | null
) {
  let result: IssueResult;
  try {
    result = await deps.provider.registIssue(corpNum, plan.mgtKey, plan.invoice);
  } catch {
    result = { ok: 'unknown', code: 'PROVIDER_UNKNOWN', message: '공급자 호출 중 예외' };
  }
  const { invRef } = invoiceRefs(deps.db, cc, invoiceId);
  const { patch, outcome } = issueOutcome(result, { invoiceId, window: plan.window, ts: deps.serverTimestamp() });

  await deps.db.runTransaction(async (tx: any) => {
    const snap = await tx.get(invRef);
    const cur = snap.exists ? (snap.data() as Record<string, unknown>) : null;
    if (cur && cur.mgt_key === plan.mgtKey && canRecord(cur.issue_state, patch.issue_state)) {
      tx.update(invRef, { ...patch, updated_at: deps.serverTimestamp() });
    }
    if (idem) tx.set(idem, idemDone(outcome, deps.serverTimestamp()), { merge: true });
  });
  return outcome;
}
