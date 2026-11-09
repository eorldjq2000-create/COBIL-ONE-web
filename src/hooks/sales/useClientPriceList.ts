import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { useApiClient } from '@/lib/apiClient';

export interface PricePeriodRow {
  version: number; unit_price: number; valid_from: string; valid_to: string | null; note?: string;
}
export interface ClientPriceRow {
  priceId: string; item_key: string; item_name: string; periods: PricePeriodRow[]; rev: number; current: PricePeriodRow | null;
}
export interface SavePriceBody {
  client_id: string; item_id?: string | null; price_key?: string; item_name?: string; unit_price: number;
  valid_from?: string; valid_to?: string | null; note?: string; expected_rev: number; period_version?: number;
}
export interface ResolvedPrice { unit_price: number; source: string; version?: number; valid_to?: string | null }
export interface PricedLine { item_id?: string | null; unit_price: number; list_price?: number; price_list_version?: number; price_source?: string }

export function useClientPriceList(clientId: string) {
  const apiFetch = useApiClient();
  const [items, setItems] = useState<ClientPriceRow[]>([]);
  const [loading, setLoading] = useState(false);

  const reload = useCallback(async () => {
    if (!clientId) { setItems([]); return; }
    setLoading(true);
    try {
      const all: ClientPriceRow[] = [];
      let cursor = '';
      for (let guard = 0; guard < 50; guard += 1) {
        const res = await apiFetch(`/api/v2/r/price-lists?party_id=${encodeURIComponent(clientId)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'LOAD_FAILED');
        all.push(...(data.items || data.rows || []));
        if (!data.nextCursor) break;
        cursor = data.nextCursor;
      }
      setItems(all);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, clientId]);

  useEffect(() => { reload().catch(() => setItems([])); }, [reload]);

  const save = useCallback(async (body: SavePriceBody) => {
    const res = await apiFetch('/api/v2/r/price-lists', {
      method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) await reload();
    return { ok: res.ok, code: data.code as string | undefined, error: data.error as string | undefined };
  }, [apiFetch, reload]);

  const remove = useCallback(async (priceId: string, period: number, rev: number) => {
    const res = await apiFetch(`/api/v2/r/price-lists/${encodeURIComponent(priceId)}?period=${period}&expected_rev=${rev}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    if (res.ok) await reload();
    return { ok: res.ok, code: data.code as string | undefined, error: data.error as string | undefined };
  }, [apiFetch, reload]);

  const history = useCallback(async (priceId: string, cursor?: string) => {
    const q = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
    const res = await apiFetch(`/api/v2/r/price-lists/${encodeURIComponent(priceId)}/history${q}`);
    const data = await res.json().catch(() => ({}));
    return { items: (data.items || data.rows || []) as Record<string, unknown>[], nextCursor: data.nextCursor as string | undefined };
  }, [apiFetch]);

  return { items, loading, reload, save, remove, history };
}

/** 거래처 서버 검색 + 커서 (Review #15) */
export function useClientSearch() {
  const apiFetch = useApiClient();
  return useCallback(async (q: string, cursor?: string) => {
    const qs = `q=${encodeURIComponent(q)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const res = await apiFetch(`/api/v2/r/parties?${qs}`);
    const data = await res.json().catch(() => ({}));
    const parties = (data.clients || data.rows || []).map((p: any) => ({
      id: p.id,
      client_name: p.trade_name || p.legal_name || p.party_code || '거래처',
    }));
    return { clients: parties, nextCursor: data.nextCursor as string | undefined };
  }, [apiFetch]);
}

/** 서버 resolve 호출 — 서버 수주 계산과 같은 순수 함수를 쓰므로 화면 표시와 어긋나지 않는다. */
export function useResolvePrices() {
  const apiFetch = useApiClient();
  return useCallback(async (clientId: string, lines: { item_id?: string | null; price_key?: string }[]) => {
    if (!clientId || lines.length === 0) return {} as Record<number, ResolvedPrice>;
    const res = await apiFetch('/api/v2/r/price-rules', { method: 'POST', body: JSON.stringify({ client_id: clientId, lines }) });
    if (!res.ok) return {} as Record<number, ResolvedPrice>;
    const data = await res.json().catch(() => ({}));
    return (data.prices || {}) as Record<number, ResolvedPrice>;
  }, [apiFetch]);
}

/** 수주 폼: 거래처·품목이 정해지면 적용 단가·출처·버전을 줄에 채운다. refresh() 는 409 PRICE_CHANGED 뒤 재조회용. */
export function useResolvedOrderPrices<T extends PricedLine>(clientId: string, items: T[], setItems: Dispatch<SetStateAction<T[]>>) {
  const resolve = useResolvePrices();
  const [tick, setTick] = useState(0);
  const ids = items.map(i => i.item_id || '').join('|');
  const seq = useRef(0);
  useEffect(() => {
    const lines = ids.split('|').map(id => ({ item_id: id || null }));
    if (!clientId || !ids.replace(/\|/g, '')) return;
    const mine = (seq.current += 1);
    resolve(clientId, lines).then((prices) => {
      if (mine !== seq.current) return;
      setItems(prev => prev.map((it, idx) => {
        const p = prices[idx];
        if (!p || !it.item_id) return it;
        if (it.list_price === p.unit_price && it.price_list_version === p.version) return it;
        return { ...it, unit_price: p.unit_price, list_price: p.unit_price, price_list_version: p.version, price_source: p.source };
      }));
    }).catch(() => undefined);
  }, [clientId, ids, tick, resolve, setItems]);
  return { refresh: () => setTick(n => n + 1) };
}
