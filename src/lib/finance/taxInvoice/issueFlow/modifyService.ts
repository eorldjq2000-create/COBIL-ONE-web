// 서버 전용 — 수정세금계산서(6대 사유) 발행: planModification 결과마다 새 문서를 만들고 차례로 발행
import { canSeeDoc } from '@/lib/branch/branchScope';
import { planModification, type ModificationInput, type PlannedModificationDocument } from '../modification';
import type { PartySnapshot, TaxInvoiceItem } from '../schema';
import { TaxFlowError, type TaxFlowCode } from './errors';
import { checkIdem, idemDone, idemRef, idemStart, replayOutcome } from './idempotency';
import { planIssueStart, type IssueStartPlan } from './issuePlan';
import { callAndRecord, startPatch } from './issueService';
import { singleItem, supplierFromCompany } from './snapshots';
import { invoiceRefs, type FlowActor, type FlowDeps, type StoredOutcome } from './types';
import {
  checkTaxInvoiceTokenBalance,
  getTaxInvoiceTokenPrice,
  reserveTaxInvoiceTokenLocksInTx,
  completeTaxInvoiceTokenLock,
  refundTaxInvoiceTokenLock,
} from '@/services/tokens/tokenConsumers';

export interface ModifyInput {
  invoiceId: string;
  key: string;
  reason: number;
  input: ModificationInput;
}

/** 원본 전체를 음수로 상쇄하는 사유 — 같은 원본에 두 번 하면 이중 상쇄가 된다 */
const FULL_NEGATION = [1, 4, 5, 6];

function itemsFor(pd: PlannedModificationDocument, fallbackName: string): TaxInvoiceItem[] {
  const items = pd.items;
  if (items && items.length > 0 && items.reduce((s, it) => s + it.supply, 0) === pd.supply_amount) return items;
  return [singleItem(fallbackName, pd.supply_amount)];
}

function modifyDoc(org: Record<string, unknown>, pd: PlannedModificationDocument, groupId: string, actor: FlowActor, ts: unknown) {
  const orgItems = Array.isArray(org.items) ? (org.items as TaxInvoiceItem[]) : [];
  const firstName = orgItems[0]?.name || (orgItems[0] as any)?.item_name || '수정세금계산서';
  return {
    branch_id: org.branch_id ?? null,
    type: '매출',
    issue_type: 'MODIFY',
    modify_code: pd.modify_code,
    org_nts_confirm_no: pd.org_nts_confirm_no,
    modify_group_id: groupId,
    date: pd.write_date,
    write_date: pd.write_date,
    supply_amount: pd.supply_amount,
    tax_amount: pd.tax_amount,
    tax_type: org.tax_type === 'ZERO_TAX' ? 'ZERO_TAX' : 'TAX',
    items: itemsFor(pd, firstName),
    buyer_snapshot: org.buyer_snapshot,
    created_at: ts,
    created_by: actor.uid,
  };
}

export async function modifyInvoice(deps: FlowDeps, actor: FlowActor, input: ModifyInput) {
  // TI-TOKEN-1: 수정 발행 전 토큰 잔액 확인 (문서 수만큼 사전 검사)
  const pricePerIssue = await getTaxInvoiceTokenPrice(deps.db);
  const docCount = input.reason === 1 || input.reason === 5 ? 2 : 1;
  const requiredTokens = pricePerIssue * docCount;
  const balanceCheck = await checkTaxInvoiceTokenBalance(deps.db, actor.cc, requiredTokens);
  if (!balanceCheck.ok) {
    throw new TaxFlowError('INSUFFICIENT_TOKENS', {
      balance: balanceCheck.balance,
      required: balanceCheck.required,
    });
  }

  const { companyRef, invRef } = invoiceRefs(deps.db, actor.cc, input.invoiceId);
  const idem = idemRef(deps.db, actor.cc, 'modify', input.key);
  const today = deps.todayKst();

  const started = await deps.db.runTransaction(async (tx: any) => {
    const replay = checkIdem(await tx.get(idem), 'modify', input.invoiceId);
    if (replay) return { replay };
    const orgSnap = await tx.get(invRef);
    if (!orgSnap.exists) throw new TaxFlowError('INVOICE_NOT_FOUND');
    const org = orgSnap.data() as Record<string, unknown>;
    if (!canSeeDoc(actor.userData, actor.branchSwitch, org, actor.uid)) throw new TaxFlowError('BRANCH_FORBIDDEN');
    if (org.issue_state !== 'ISSUED' || org.issue_type === 'MODIFY') throw new TaxFlowError('ILLEGAL_STATE', { issue_state: org.issue_state ?? null });
    if (org.provider_env !== deps.mode) throw new TaxFlowError('ILLEGAL_STATE', { reason: 'PROVIDER_ENV_MISMATCH' });
    if (typeof org.nts_confirm_no !== 'string' || !org.nts_confirm_no) throw new TaxFlowError('ILLEGAL_STATE', { reason: 'NO_CONFIRM_NO' });
    const full = FULL_NEGATION.includes(input.reason);
    if (full && org.modify_full_negated === true) throw new TaxFlowError('ILLEGAL_STATE', { reason: 'ALREADY_NEGATED' });

    const companySnap = await tx.get(companyRef);
    const supplier = supplierFromCompany(companySnap.exists ? companySnap.data() : undefined);
    const planned = planModification(
      {
        id: input.invoiceId,
        write_date: String(org.write_date ?? org.date ?? ''),
        supply_amount: Number(org.supply_amount),
        tax_amount: Number(org.tax_amount),
        nts_confirm_no: org.nts_confirm_no,
        items: Array.isArray(org.items) ? (org.items as TaxInvoiceItem[]) : undefined,
        buyer_snapshot: org.buyer_snapshot as PartySnapshot | undefined,
      },
      input.reason,
      input.input
    );
    if (!planned.ok) throw new TaxFlowError('INVOICE_BUILD_FAILED', { reason: planned.code });

    const count = (typeof org.modify_count === 'number' ? org.modify_count : 0) + 1;
    const groupId = `${input.invoiceId}-M${count}`;
    const ts = deps.serverTimestamp();
    const docs = planned.documents.map((pd) => {
      const ref = companyRef.collection('TaxInvoices').doc();
      const data = modifyDoc(org, pd, groupId, actor, ts);
      const plan = planIssueStart({ invoiceId: ref.id, doc: data, today, holidays: [], buyer: null, supplier, itemName: '' });
      return { ref, data, plan };
    });

    let lockKeys: (string | null)[] = [];
    if (pricePerIssue > 0) {
      try {
        const lockResults = await reserveTaxInvoiceTokenLocksInTx(
          tx,
          deps.db,
          actor.cc,
          docs.map((d) => ({
            invoiceId: d.ref.id,
            attempt: d.plan.attempt,
            uid: actor.uid,
            tokens: pricePerIssue,
          }))
        );
        lockKeys = lockResults.map((r) => r.idempotencyKey);
      } catch (tokenErr: any) {
        if (tokenErr?.code === 'INSUFFICIENT_TOKENS' || tokenErr?.message?.includes('Insufficient')) {
          throw new TaxFlowError('INSUFFICIENT_TOKENS', {
            balance: tokenErr.balance ?? 0,
            required: requiredTokens,
          });
        }
        throw tokenErr;
      }
    } else {
      lockKeys = docs.map(() => null);
    }

    for (let i = 0; i < docs.length; i++) {
      const d = docs[i];
      tx.set(d.ref, {
        ...d.data,
        ...startPatch(deps, actor, d.plan, supplier),
        ...(lockKeys[i] ? { token_lock_key: lockKeys[i] } : {}),
      });
    }

    tx.update(invRef, { modify_count: count, last_modify_group_id: groupId, ...(full ? { modify_full_negated: true } : {}) });
    tx.set(idem, idemStart('modify', input.invoiceId, actor.uid, ts));
    return {
      groupId,
      supplier,
      docs: docs.map((d, i) => ({ id: d.ref.id as string, plan: d.plan, lockKey: lockKeys[i] })),
    };
  });

  if ('replay' in started && started.replay) return replayOutcome(started.replay);
  const { groupId, supplier, docs } = started as {
    groupId: string;
    supplier: PartySnapshot;
    docs: { id: string; plan: IssueStartPlan; lockKey: string | null }[];
  };

  const documents: { invoice_id: string; issue_state: string }[] = [];
  let failure: StoredOutcome | null = null;
  for (const d of docs) {
    if (failure) {
      await markSkipped(deps, actor.cc, d.id, d.plan.mgtKey);
      if (d.lockKey) {
        await refundTaxInvoiceTokenLock(deps.db, actor.cc, d.lockKey, {
          description: '수정세금계산서 연속 발행 스킵 환원',
          keyStatus: 'FAILED',
        });
      }
      documents.push({ invoice_id: d.id, issue_state: 'FAILED' });
      continue;
    }
    const outcome = await callAndRecord(deps, actor.cc, d.id, d.plan, supplier.corp_num, null);
    documents.push({ invoice_id: d.id, issue_state: outcome.ok ? 'ISSUED' : String(outcome.detail?.issue_state ?? 'UNKNOWN') });
    if (outcome.ok) {
      if (d.lockKey) await completeTaxInvoiceTokenLock(deps.db, actor.cc, d.lockKey);
    } else if (outcome.code === 'PROVIDER_RESULT_UNKNOWN' || outcome.detail?.issue_state === 'UNKNOWN') {
      failure = outcome;
    } else {
      if (d.lockKey) {
        await refundTaxInvoiceTokenLock(deps.db, actor.cc, d.lockKey, {
          description: '수정세금계산서 발행 실패 환원',
          keyStatus: 'FAILED',
        });
      }
      failure = outcome;
    }
  }

  const final: StoredOutcome = failure
    ? { ok: false, code: failure.code, detail: { ...(failure.detail || {}), group_id: groupId, documents }, body: {} }
    : { ok: true, body: { success: true, group_id: groupId, documents } };
  await deps.db.runTransaction(async (tx: any) => {
    tx.set(idem, idemDone(final, deps.serverTimestamp()), { merge: true });
  });
  if (!final.ok) throw new TaxFlowError(final.code as TaxFlowCode, final.detail);
  return final.body;
}

/** 앞 문서가 실패하면 뒤 문서는 호출하지 않고 FAILED 로 둔다(나중에 발행 버튼으로 다시 시도 가능) */
async function markSkipped(deps: FlowDeps, cc: string, invoiceId: string, mgtKey: string) {
  const { invRef } = invoiceRefs(deps.db, cc, invoiceId);
  await deps.db.runTransaction(async (tx: any) => {
    const snap = await tx.get(invRef);
    const cur = snap.exists ? (snap.data() as Record<string, unknown>) : null;
    if (cur && cur.mgt_key === mgtKey && cur.issue_state === 'PENDING') {
      tx.update(invRef, { issue_state: 'FAILED', nts_sync_due: false, issue_error: { code: 'SKIPPED_PREVIOUS_FAILED', message: '앞 문서 발행 실패로 보류' } });
    }
  });
}
