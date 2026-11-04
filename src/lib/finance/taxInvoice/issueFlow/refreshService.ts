// 서버 전용 — 상태 새로고침(화면 버튼·크론 공용). 조회는 트랜잭션 밖, 반영은 트랜잭션 안에서 다시 읽고 단조 전이
import { canSeeDoc } from '@/lib/branch/branchScope';
import type { GetInfoResult } from '../provider';
import { TaxFlowError } from './errors';
import { patchFromInfo, REFRESHABLE_STATES } from './refreshPlan';
import { invoiceRefs, type FlowActor, type FlowDeps } from './types';

export interface RefreshResult {
  success: true;
  invoice_id: string;
  issue_state: unknown;
  nts_status: unknown;
  changed: boolean;
}

export async function refreshInvoice(
  deps: FlowDeps,
  actor: FlowActor | null,
  cc: string,
  invoiceId: string
): Promise<RefreshResult> {
  const { invRef } = invoiceRefs(deps.db, cc, invoiceId);
  const snap = await invRef.get();
  if (!snap.exists) throw new TaxFlowError('INVOICE_NOT_FOUND');
  const doc = snap.data() as Record<string, unknown>;
  if (actor && !canSeeDoc(actor.userData, actor.branchSwitch, doc, actor.uid)) throw new TaxFlowError('BRANCH_FORBIDDEN');
  if (!REFRESHABLE_STATES.includes(String(doc.issue_state))) throw new TaxFlowError('ILLEGAL_STATE', { issue_state: doc.issue_state ?? null });
  if (doc.provider_env !== deps.mode) throw new TaxFlowError('ILLEGAL_STATE', { reason: 'PROVIDER_ENV_MISMATCH' });
  const supplier = doc.supplier_snapshot as { corp_num?: unknown } | undefined;
  const mgtKey = doc.mgt_key;
  if (typeof mgtKey !== 'string' || typeof supplier?.corp_num !== 'string') {
    throw new TaxFlowError('ILLEGAL_STATE', { reason: 'NO_MGT_KEY' });
  }

  let info: GetInfoResult;
  try {
    info = await deps.provider.getInfo(supplier.corp_num, 'SELL', mgtKey);
  } catch {
    throw new TaxFlowError('PROVIDER_FAILED', { invoice_id: invoiceId, provider_code: 'PROVIDER_UNKNOWN' });
  }
  if (info.ok !== true) {
    throw new TaxFlowError('PROVIDER_FAILED', {
      invoice_id: invoiceId,
      provider_code: info.code,
      retryable: info.retryable,
    });
  }
  const okInfo = info;

  return deps.db.runTransaction(async (tx: any) => {
    const curSnap = await tx.get(invRef);
    const cur = curSnap.exists ? (curSnap.data() as Record<string, unknown>) : null;
    if (!cur || cur.mgt_key !== mgtKey) {
      return { success: true, invoice_id: invoiceId, issue_state: cur?.issue_state ?? null, nts_status: cur?.nts_status ?? null, changed: false };
    }
    const { patch, changed } = patchFromInfo(cur, okInfo, deps.nowMs());
    if (Object.keys(patch).length > 0) {
      tx.update(invRef, { ...patch, last_synced_at: deps.serverTimestamp() });
    }
    const next = { ...cur, ...patch };
    return { success: true, invoice_id: invoiceId, issue_state: next.issue_state ?? null, nts_status: next.nts_status ?? null, changed };
  });
}
