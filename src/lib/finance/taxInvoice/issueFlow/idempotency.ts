// 서버 전용 — 멱등 키 검증·문서 ID·재시도 판정
import { createHash } from 'crypto';
import { TaxFlowError, type TaxFlowCode } from './errors';
import type { StoredOutcome, TaxDb } from './types';

export type TaxAction = 'issue' | 'modify' | 'cancel';

export function readIdempotencyKey(headers: { get(name: string): string | null }): string {
  const raw = headers.get('Idempotency-Key');
  if (!raw || !raw.trim()) throw new TaxFlowError('IDEMPOTENCY_KEY_REQUIRED');
  const key = raw.trim();
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(key)) throw new TaxFlowError('INVALID_INPUT', { field: 'Idempotency-Key' });
  return key;
}

export function idemDocId(action: TaxAction, key: string): string {
  return createHash('sha256').update(`tax:${action}:${key}`).digest('hex').slice(0, 40);
}

export function idemRef(db: TaxDb, cc: string, action: TaxAction, key: string) {
  return db.collection('Companies').doc(cc).collection('IdempotentKeys').doc(idemDocId(action, key));
}

/**
 * 트랜잭션 안에서 멱등 문서를 확인한다.
 * - 없음 → null (진행)
 * - 다른 대상에 쓰인 키 → IDEMPOTENCY_KEY_REUSED
 * - 처리 중 → REQUEST_IN_PROGRESS
 * - 끝남 → 저장된 결과(재시도 응답)
 */
export function checkIdem(
  snap: { exists: boolean; data(): Record<string, unknown> | undefined },
  action: TaxAction,
  invoiceId: string
): StoredOutcome | null {
  if (!snap.exists) return null;
  const d = snap.data() || {};
  if (d.action !== action || d.invoice_id !== invoiceId) throw new TaxFlowError('IDEMPOTENCY_KEY_REUSED');
  if (d.state !== 'DONE' || !d.outcome || typeof d.outcome !== 'object') throw new TaxFlowError('REQUEST_IN_PROGRESS');
  return d.outcome as StoredOutcome;
}

export function idemStart(action: TaxAction, invoiceId: string, uid: string, ts: unknown) {
  return { action, invoice_id: invoiceId, state: 'IN_PROGRESS', created_by: uid, created_at: ts };
}

export function idemDone(outcome: StoredOutcome, ts: unknown) {
  return { state: 'DONE', outcome, finished_at: ts };
}

/** 저장된 결과를 응답으로 되살린다(실패였으면 같은 오류를 다시 던진다) */
export function replayOutcome(outcome: StoredOutcome): Record<string, unknown> {
  if (!outcome.ok && outcome.code) {
    throw new TaxFlowError(outcome.code as TaxFlowCode, { ...(outcome.detail || {}), replay: true });
  }
  return { ...outcome.body, replay: true };
}
