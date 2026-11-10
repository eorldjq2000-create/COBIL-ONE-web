"use client";

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import type { LedgerSide, LedgerSummaryItem, LedgerDetailItem } from '@/services/finance/ledgerQuery';
import type { CounterpartyData } from '@/services/finance/counterparties';
import type { ManualLedgerKind } from '@/services/finance/manualLedger';

export function useClientLedger() {
  const { appUser } = useAuth();
  const companyCode = appUser?.company_code;

  const [side, setSide] = useState<LedgerSide>('AR');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [summaries, setSummaries] = useState<LedgerSummaryItem[]>([]);
  const [loadingSummaries, setLoadingSummaries] = useState(false);
  const [details, setDetails] = useState<LedgerDetailItem[]>([]);
  const [openingBalance, setOpeningBalance] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [counterparties, setCounterparties] = useState<CounterpartyData[]>([]);
  const [loadingCounterparties, setLoadingCounterparties] = useState(false);

  const fetchSummaries = useCallback(async (currentSide: LedgerSide) => {
    setLoadingSummaries(true);
    try {
      const headers: Record<string, string> = {};
      if (companyCode) headers['x-company-id'] = companyCode;
      const res = await fetch(`/api/v2/engines/openitem/balances?ledger_side=${currentSide}`, { headers });
      const data = await res.json();
      if (res.ok && Array.isArray(data.rows)) {
        setSummaries(data.rows.map((r: any) => ({
          client_id: r.party_id,
          name: r.party_name || r.party_id,
          total_debit: Number(r.balance_krw || 0),
          total_credit: 0,
          net_balance: Number(r.balance_krw || 0),
        })));
      } else {
        const legacyRes = await fetch(`/api/finance/ledger?side=${currentSide}`);
        const legacyData = await legacyRes.json();
        if (legacyData.success && Array.isArray(legacyData.summary)) {
          setSummaries(legacyData.summary);
        }
      }
    } catch {
      setSummaries([]);
    } finally {
      setLoadingSummaries(false);
    }
  }, [companyCode]);

  const fetchDetails = useCallback(async (currentSide: LedgerSide, clientId: string) => {
    setLoadingDetails(true);
    try {
      const res = await fetch(`/api/finance/ledger?side=${currentSide}&client_id=${clientId}`);
      const data = await res.json();
      if (data.success) {
        setDetails(data.items || []);
        setOpeningBalance(data.openingBalance || 0);
        setNextCursor(data.next_cursor || null);
        setHasMore(Boolean(data.has_more));
      }
    } catch {
      setDetails([]);
      setOpeningBalance(0);
      setNextCursor(null);
      setHasMore(false);
    } finally {
      setLoadingDetails(false);
    }
  }, []);

  const loadMoreDetails = useCallback(async () => {
    if (!selectedClientId || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const url = `/api/finance/ledger?side=${side}&client_id=${selectedClientId}&cursor=${nextCursor}`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.success && Array.isArray(data.items)) {
        setDetails(prev => [...prev, ...data.items]);
        setNextCursor(data.next_cursor || null);
        setHasMore(Boolean(data.has_more));
      }
    } finally {
      setLoadingMore(false);
    }
  }, [selectedClientId, nextCursor, loadingMore, side]);

  const fetchCounterparties = useCallback(async () => {
    setLoadingCounterparties(true);
    try {
      const headers: Record<string, string> = {};
      if (companyCode) headers['x-company-id'] = companyCode;
      const res = await fetch('/api/v2/r/parties?limit=100', { headers });
      const data = await res.json();
      if (res.ok && Array.isArray(data.rows)) {
        setCounterparties(data.rows.map((r: any) => ({
          id: r.id,
          client_name: r.legal_name || r.trade_name || r.party_code,
          business_number: r.tax_number || undefined,
          biz_no: r.tax_number || undefined,
          contact: r.contact || undefined,
          email: r.email || undefined,
        })));
      } else {
        const legacyRes = await fetch('/api/finance/counterparties?limit=100');
        const legacyData = await legacyRes.json();
        if (legacyData.success && Array.isArray(legacyData.items)) {
          setCounterparties(legacyData.items);
        }
      }
    } catch {
      setCounterparties([]);
    } finally {
      setLoadingCounterparties(false);
    }
  }, [companyCode]);

  useEffect(() => {
    fetchSummaries(side);
    setSelectedClientId(null);
    setDetails([]);
  }, [side, fetchSummaries]);

  useEffect(() => {
    if (selectedClientId) {
      fetchDetails(side, selectedClientId);
    } else {
      setDetails([]);
    }
  }, [selectedClientId, side, fetchDetails]);

  const selectClient = (id: string | null) => {
    setSelectedClientId(id);
  };

  const createManualEntry = async (p: {
    kind: ManualLedgerKind; clientId: string; amount: number; date: string; memo?: string; accountCode?: string;
  }) => {
    const key = `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const res = await fetch('/api/finance/ledger/manual', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body: JSON.stringify({
        side, kind: p.kind, client_id: p.clientId, amount: p.amount,
        date: p.date, memo: p.memo, account_code: p.accountCode,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '수기 등록에 실패했습니다.');
    await fetchSummaries(side);
    if (selectedClientId === p.clientId) await fetchDetails(side, p.clientId);
    return data;
  };

  const addCounterparty = async (p: { client_name: string; contact?: string; email?: string; business_number?: string }) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (companyCode) headers['x-company-id'] = companyCode;
    const res = await fetch('/api/v2/r/parties', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        party_code: `P-${Date.now().toString(36).toUpperCase()}`,
        legal_name: p.client_name,
        trade_name: p.client_name,
        tax_number: p.business_number ? p.business_number.replace(/\D/g, '') : null,
      }),
    });
    let data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const fallbackRes = await fetch('/api/finance/counterparties', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(p),
      });
      data = await fallbackRes.json();
      if (!fallbackRes.ok) throw new Error(data.error || '거래처 등록에 실패했습니다.');
    }
    await fetchCounterparties();
    return data.item || data;
  };

  return {
    side, setSide, selectedClientId, selectClient, summaries, loadingSummaries,
    details, openingBalance, hasMore, loadingDetails, loadingMore, loadMoreDetails,
    counterparties, loadingCounterparties, fetchCounterparties, createManualEntry, addCounterparty,
    refresh: () => {
      fetchSummaries(side);
      if (selectedClientId) fetchDetails(side, selectedClientId);
    },
  };
}
