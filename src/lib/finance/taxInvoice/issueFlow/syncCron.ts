// 서버 전용 — 발행 진행 중·국세청 전송 대기 문서의 상태 동기화(크론)
import { TaxFlowError } from './errors';
import { refreshInvoice } from './refreshService';
import type { FlowDeps } from './types';

export const SYNC_BATCH_LIMIT = 50;
export const SYNC_BUDGET_MS = 45_000;

export interface SyncSummary {
  scanned: number;
  changed: number;
  failed: number;
  dropped: number;
  timed_out: boolean;
}

export async function runTaxSync(deps: FlowDeps, startMs: number = deps.nowMs()): Promise<SyncSummary> {
  const summary: SyncSummary = { scanned: 0, changed: 0, failed: 0, dropped: 0, timed_out: false };
  const snap = await deps.db
    .collectionGroup('TaxInvoices')
    .where('nts_sync_due', '==', true)
    .limit(SYNC_BATCH_LIMIT)
    .get();

  for (const d of snap.docs) {
    if (deps.nowMs() - startMs > SYNC_BUDGET_MS) {
      summary.timed_out = true;
      break;
    }
    summary.scanned += 1;
    const cc = d.ref?.parent?.parent?.id;
    const data = d.data() as Record<string, unknown>;
    if (typeof cc !== 'string' || !cc) {
      summary.failed += 1;
      continue;
    }
    // 다른 환경(목·시험)에서 발행된 문서는 이 서버의 공급자로 조회할 수 없다 — 대상에서 뺀다
    if (data.provider_env !== deps.mode) {
      await d.ref.update({ nts_sync_due: false, sync_dropped_reason: 'PROVIDER_ENV_MISMATCH' });
      summary.dropped += 1;
      continue;
    }
    try {
      const r = await refreshInvoice(deps, null, cc, d.id);
      if (r.changed) summary.changed += 1;
    } catch (err: unknown) {
      if (err instanceof TaxFlowError && err.code === 'ILLEGAL_STATE') {
        await d.ref.update({ nts_sync_due: false, sync_dropped_reason: 'ILLEGAL_STATE' });
        summary.dropped += 1;
      } else {
        summary.failed += 1;
      }
    }
  }
  return summary;
}
