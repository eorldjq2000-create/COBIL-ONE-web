'use client';

import { useCallback, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { v2AuthFetch } from '@/lib/v2/authFetch';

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

async function call<T>(url: string, init?: RequestInit, companyId?: string): Promise<T> {
  const headers = new Headers(init?.headers);
  if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (companyId && !headers.has('x-company-id')) headers.set('x-company-id', companyId);
  const res = await (url.startsWith('/api/v2/') ? v2AuthFetch : fetch)(url, { ...init, headers });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || String(res.status));
  return json as T;
}

/** 통장 대사 화면용. 금액·회사는 보내지 않는다(서버가 거래 문서 값을 쓴다) */
export function useBankReconcile(accountId: string, companyIdProp?: string) {
  const auth = useAuth?.();
  const companyId = companyIdProp || auth?.appUser?.company_code || '';
  const [rows, setRows] = useState<BankTxRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (status: ReconcileStatus, cursor?: string) => {
    if (!accountId) return;
    setLoading(true);
    try {
      try {
        const res = await call<{ items: any[] }>(`/api/v2/finance/bank-cards?kind=BANK`, undefined, companyId);
        if (Array.isArray(res.items) && res.items.length > 0) {
          const filtered = res.items.filter((it: any) => !it.bank_account_id || it.bank_account_id === accountId);
          const mapped: BankTxRow[] = filtered.map((it: any) => ({
            id: it.id,
            date_ymd: it.occurred_at ? it.occurred_at.slice(0, 10) : null,
            date: it.occurred_at || null,
            summary: it.reference || it.summary || '은행 거래',
            amount: Math.abs(Number(it.amount_krw || 0)),
            type: Number(it.amount_krw || 0) >= 0 ? 'DEPOSIT' : 'WITHDRAWAL',
            reconcile_status: it.status || 'UNMATCHED',
            journal_id: it.journal_id || null,
            match_kind: null,
            matched_at: null,
          }));
          setRows(mapped);
          setNextCursor(null);
          return;
        }
      } catch {
        // fallback to legacy
      }
      const q = new URLSearchParams({ account_id: accountId, status });
      if (cursor) q.set('cursor', cursor);
      const r = await call<{ transactions: BankTxRow[]; nextCursor: string | null }>(`${BASE}?${q}`, undefined, companyId);
      setRows((prev) => (cursor ? [...prev, ...r.transactions] : r.transactions));
      setNextCursor(r.nextCursor);
    } finally { setLoading(false); }
  }, [accountId, companyId]);

  const candidates = useCallback(async (txId: string, wide = false): Promise<CandidateResult> => {
    const v2Url = `/api/v2/engines/bankrec/${encodeURIComponent(txId)}/candidates${wide ? '?wide=1' : ''}`;
    try {
      const data = await call<{ candidates?: any[]; manualCandidates?: any[]; suggested?: boolean; ambiguous?: boolean }>(
        v2Url,
        undefined,
        companyId
      );
      const raw = Array.isArray(data.candidates) ? data.candidates : [];
      const mapped: BankCandidate[] = raw.map((c: any) => ({
        id: c.id || c.journal_line_id || '',
        date: c.date || c.posting_date || '',
        description: c.description || c.kind || '',
        total_amount: Number(c.total_amount ?? c.amount_krw ?? 0),
        status: c.status || 'CONFIRMED',
        kind: c.kind || 'ACCOUNT',
        dateDiffDays: c.dateDiffDays ?? c.date_diff_days ?? null,
      }));
      return {
        candidates: mapped,
        manualCandidates: data.manualCandidates || [],
        suggested: data.suggested ?? mapped.length === 1,
        ambiguous: data.ambiguous ?? mapped.length > 1,
        truncated: false,
        dateUnknown: false,
      };
    } catch {
      return call<CandidateResult>(`${BASE}/${encodeURIComponent(txId)}/candidates${wide ? '?wide=1' : ''}`, undefined, companyId);
    }
  }, [companyId]);

  const post = useCallback(async (txId: string, action: string, body: unknown) => {
    const v2Url = `/api/v2/engines/bankrec/${encodeURIComponent(txId)}/${action}`;
    try {
      return await call<{ idempotent?: boolean; journalId?: string }>(
        v2Url,
        { method: 'POST', body: JSON.stringify(body) },
        companyId
      );
    } catch {
      return await call<{ idempotent?: boolean; journalId?: string }>(
        `${BASE}/${encodeURIComponent(txId)}/${action}`,
        { method: 'POST', body: JSON.stringify(body) },
        companyId
      );
    }
  }, [companyId]);

  return { rows, nextCursor, loading, load, candidates, post };
}
