// 서버 전용 — 발행취소(국세청 전송 전만). 전송 후에는 수정발행으로 안내
import { canSeeDoc } from '@/lib/branch/branchScope';
import { ALLOWED_ISSUE_STATE_TRANSITIONS } from '../providerState';
import type { CancelResult } from '../provider';
import { TaxFlowError, type TaxFlowCode } from './errors';
import { checkIdem, idemDone, idemRef, idemStart, replayOutcome } from './idempotency';
import { invoiceRefs, type FlowActor, type FlowDeps, type StoredOutcome } from './types';

export interface CancelInput {
  invoiceId: string;
  key: string;
  memo: string;
}

/** 취소 가능 판정(순수) — ISSUED 이고 국세청 전송이 시작되기 전 */
export function assertCancelable(doc: Record<string, unknown>, mode: string): { mgtKey: string; corpNum: string } {
  const state = typeof doc.issue_state === 'string' ? doc.issue_state : 'NONE';
  if (!(ALLOWED_ISSUE_STATE_TRANSITIONS[state] ?? []).includes('CANCELED') || state !== 'ISSUED') {
    throw new TaxFlowError('ILLEGAL_STATE', { issue_state: doc.issue_state ?? null });
  }
  if (doc.nts_status === 'SENT' || doc.nts_status === 'SUCCESS') throw new TaxFlowError('CANCEL_AFTER_NTS');
  if (doc.provider_env !== mode) throw new TaxFlowError('ILLEGAL_STATE', { reason: 'PROVIDER_ENV_MISMATCH' });
  const supplier = doc.supplier_snapshot as { corp_num?: unknown } | undefined;
  if (typeof doc.mgt_key !== 'string' || typeof supplier?.corp_num !== 'string') {
    throw new TaxFlowError('ILLEGAL_STATE', { reason: 'NO_MGT_KEY' });
  }
  return { mgtKey: doc.mgt_key, corpNum: supplier.corp_num };
}

export function cancelOutcome(result: CancelResult, invoiceId: string): StoredOutcome {
  if (result.ok === true) return { ok: true, body: { success: true, invoice_id: invoiceId, issue_state: 'CANCELED' } };
  if (result.ok === 'unknown') {
    return { ok: false, code: 'PROVIDER_RESULT_UNKNOWN', detail: { invoice_id: invoiceId, issue_state: 'ISSUED' }, body: {} };
  }
  return {
    ok: false,
    code: 'PROVIDER_FAILED',
    detail: { invoice_id: invoiceId, issue_state: 'ISSUED', provider_code: result.code, provider_message: result.message.slice(0, 200) },
    body: {},
  };
}

export async function cancelInvoice(deps: FlowDeps, actor: FlowActor, input: CancelInput) {
  const cancelIssue = deps.provider.cancelIssue;
  if (typeof cancelIssue !== 'function') throw new TaxFlowError('CANCEL_NOT_SUPPORTED');
  const { invRef } = invoiceRefs(deps.db, actor.cc, input.invoiceId);
  const idem = idemRef(deps.db, actor.cc, 'cancel', input.key);

  const started = await deps.db.runTransaction(async (tx: any) => {
    const replay = checkIdem(await tx.get(idem), 'cancel', input.invoiceId);
    if (replay) return { replay };
    const snap = await tx.get(invRef);
    if (!snap.exists) throw new TaxFlowError('INVOICE_NOT_FOUND');
    const doc = snap.data() as Record<string, unknown>;
    if (!canSeeDoc(actor.userData, actor.branchSwitch, doc, actor.uid)) throw new TaxFlowError('BRANCH_FORBIDDEN');
    const target = assertCancelable(doc, deps.mode);
    tx.set(idem, idemStart('cancel', input.invoiceId, actor.uid, deps.serverTimestamp()));
    return { target };
  });
  if ('replay' in started && started.replay) return replayOutcome(started.replay);
  const { target } = started as { target: { mgtKey: string; corpNum: string } };

  let result: CancelResult;
  try {
    result = await cancelIssue.call(deps.provider, target.corpNum, 'SELL', target.mgtKey, input.memo);
  } catch {
    result = { ok: 'unknown', code: 'PROVIDER_UNKNOWN', message: '공급자 호출 중 예외' };
  }
  const outcome = cancelOutcome(result, input.invoiceId);

  await deps.db.runTransaction(async (tx: any) => {
    const snap = await tx.get(invRef);
    const cur = snap.exists ? (snap.data() as Record<string, unknown>) : null;
    if (outcome.ok && cur && cur.mgt_key === target.mgtKey && cur.issue_state === 'ISSUED') {
      tx.update(invRef, {
        issue_state: 'CANCELED',
        status: 'CANCELED',
        nts_sync_due: false,
        canceled_at: deps.serverTimestamp(),
        canceled_by: actor.uid,
        cancel_memo: input.memo,
        updated_at: deps.serverTimestamp(),
      });
    }
    tx.set(idem, idemDone(outcome, deps.serverTimestamp()), { merge: true });
  });
  if (!outcome.ok) throw new TaxFlowError(outcome.code as TaxFlowCode, outcome.detail);
  return outcome.body;
}
