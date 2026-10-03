'use client';

import { useCallback, useState } from 'react';

export interface BankTxRow {
  id: string; date_ymd: string | null; date: string | null; summary: string; amount: number; type: string;
  reconcile_status: string | null; journal_id: string | null; match_kind: string | null; matched_at: string | null;
}
export interface BankCandidate {
  id: string; date: string; description: string; total_amount: number; status: string;
  kind: 'ACCOUNT' | 'LEGACY'; dateDiffDays: number | null;
}
export interface CandidateResult {
  candidates: BankCandidate[]; manualCandidates: BankCandidate[]; suggested: boolean; ambiguous: boolean;
  truncated: boolean; dateUnknown: boolean;
}
export type ReconcileStatus = 'UNMATCHED' | 'MATCHED' | 'ALL';

const BASE = '/api/finance/bank/transactions';
const JSON_HEADERS = { 'Content-Type': 'application/json' };

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || String(res.status));
  return json as T;
}

/** 통장 대사 화면용. 금액·회사는 보내지 않는다(서버가 거래 문서 값을 쓴다) */
export function useBankReconcile(accountId: string) {
  const [rows, setRows] = useState<BankTxRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (status: ReconcileStatus, cursor?: string) => {
    if (!accountId) return;
    setLoading(true);
    try {
      const q = new URLSearchParams({ account_id: accountId, status });
      if (cursor) q.set('cursor', cursor);
      const r = await call<{ transactions: BankTxRow[]; nextCursor: string | null }>(`${BASE}?${q}`);
      setRows((prev) => (cursor ? [...prev, ...r.transactions] : r.transactions));
      setNextCursor(r.nextCursor);
    } finally { setLoading(false); }
  }, [accountId]);

  const candidates = useCallback((txId: string, wide = false) =>
    call<CandidateResult>(`${BASE}/${encodeURIComponent(txId)}/candidates${wide ? '?wide=1' : ''}`), []);

  const post = useCallback((txId: string, action: string, body: unknown) =>
    call<{ idempotent?: boolean; journalId?: string }>(`${BASE}/${encodeURIComponent(txId)}/${action}`, {
      method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(body),
    }), []);

  return { rows, nextCursor, loading, load, candidates, post };
}
