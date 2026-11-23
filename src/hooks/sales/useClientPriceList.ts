import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { useApiClient } from '@/lib/apiClient';
import { toKstDateString } from '@/lib/kst';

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

function mapRulesToRows(rules: Record<string, any>[], today: string): ClientPriceRow[] {
  const byItem = new Map<string, Record<string, any>[]>();
  for (const r of rules) {
    const key = String(r.item_id || r.id || '');
    byItem.set(key, [...(byItem.get(key) || []), r]);
  }
  return Array.from(byItem.entries()).map(([itemId, group]) => {
    const periods: PricePeriodRow[] = group
      .map((r) => ({
        version: Number(r.row_version || 1),
        unit_price: Number(r.unit_price || 0),
        valid_from: String(r.valid_from || '').slice(0, 10),
        valid_to: r.valid_to ? String(r.valid_to).slice(0, 10) : null,
      }))
      .sort((a, b) => a.valid_from.localeCompare(b.valid_from));
    const current = periods.find((p) => p.valid_from <= today && (!p.valid_to || p.valid_to >= today)) || null;
    const head = group[0];
    return {
      priceId: String(head.id),
      item_key: `M:${itemId}`,
      item_name: String(head.item_name || itemId),
      periods,
      rev: Number(head.row_version || 1),
      current,
    };
  });
}

async function ensurePriceListId(apiFetch: ReturnType<typeof useApiClient>, validFrom: string) {
  for (const url of ['/api/v2/r/price-lists?status=ACTIVE&limit=1', '/api/v2/r/price-lists?limit=1']) {
    const res = await apiFetch(url);
    const data = res.ok ? await res.json().catch(() => ({})) : {};
    if (data.rows?.[0]?.id) return { id: String(data.rows[0].id) };
  }
  const created = await apiFetch('/api/v2/r/price-lists', {
    method: 'POST',
    headers: { 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ code: 'DEFAULT-KRW', name: '기본 단가표', currency_code: 'KRW', valid_from: validFrom }),
  });
  const data = await created.json().catch(() => ({}));
  if (!created.ok) return { error: data.error?.message || data.error, code: data.error?.code };
  return { id: String(data.id) };
}

export function useClientPriceList(clientId: string) {
  const apiFetch = useApiClient();
  const [items, setItems] = useState<ClientPriceRow[]>([]);
  const [loading, setLoading] = useState(false);

  const reload = useCallback(async () => {
    if (!clientId) { setItems([]); return; }
    setLoading(true);
    try {
      const preShaped: ClientPriceRow[] = [];
      const rawRules: Record<string, any>[] = [];
      for (let guard = 0, offset = 0; guard < 20; guard += 1) {
        const res = await apiFetch(`/api/v2/r/price-rules?party_id=${encodeURIComponent(clientId)}&limit=200&offset=${offset}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error?.message || data.error || 'LOAD_FAILED');
        if (Array.isArray(data.items)) { preShaped.push(...data.items); break; }
        const rows = Array.isArray(data.rows) ? data.rows : [];
        rawRules.push(...rows);
        if (rows.length < 200) break;
        offset += rows.length;
      }
      setItems(preShaped.length ? preShaped : mapRulesToRows(rawRules, toKstDateString()));
    } finally { setLoading(false); }
  }, [apiFetch, clientId]);

  useEffect(() => { reload().catch(() => setItems([])); }, [reload]);

  const save = useCallback(async (body: SavePriceBody) => {
    const validFrom = body.valid_from || toKstDateString();
    const listRes = await ensurePriceListId(apiFetch, validFrom);
    if (!listRes.id) return { ok: false, code: listRes.code as string | undefined, error: listRes.error as string | undefined };
    const res = await apiFetch('/api/v2/r/price-rules', {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({
        price_list_id: listRes.id, item_id: body.item_id || body.price_key, party_id: body.client_id,
        min_quantity: '0', unit_price: String(body.unit_price), valid_from: validFrom, valid_to: body.valid_to ?? null,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) await reload();
    return { ok: res.ok, code: (data.error?.code || data.code) as string | undefined, error: (data.error?.message || data.error) as string | undefined };
  }, [apiFetch, reload]);

  const remove = useCallback(async (priceId: string, _period: number, _rev: number) => {
    const res = await apiFetch(`/api/v2/r/price-rules/${encodeURIComponent(priceId)}/cancel`, {
      method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify({ reason: '단가 기간 삭제' }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) await reload();
    return { ok: res.ok, code: (data.error?.code || data.code) as string | undefined, error: (data.error?.message || data.error) as string | undefined };
  }, [apiFetch, reload]);

  const history = useCallback(async (priceId: string) => {
    const res = await apiFetch(`/api/v2/r/price-rules/${encodeURIComponent(priceId)}`);
    const data = await res.json().catch(() => ({}));
    const list = data?.id ? [data] : (data.items || data.rows || []);
    return { items: list as Record<string, unknown>[], nextCursor: data.nextCursor as string | undefined };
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
      id: p.id, client_name: p.trade_name || p.legal_name || p.party_code || '거래처',
    }));
    return { clients: parties, nextCursor: data.nextCursor as string | undefined };
  }, [apiFetch]);
}

/** 서버 단가 규칙 조회로 수주 단가를 채운다. */
export function useResolvePrices() {
  const apiFetch = useApiClient();
  return useCallback(async (clientId: string, lines: { item_id?: string | null; price_key?: string }[]) => {
    if (!clientId || lines.length === 0) return {} as Record<number, ResolvedPrice>;
    const res = await apiFetch(`/api/v2/r/price-rules?party_id=${encodeURIComponent(clientId)}&limit=200`);
    if (!res.ok) return {} as Record<number, ResolvedPrice>;
    const data = await res.json().catch(() => ({}));
    if (data.prices) return data.prices as Record<number, ResolvedPrice>;
    const today = toKstDateString();
    const byItem = new Map<string, any>();
    for (const r of data.rows || []) {
      const from = String(r.valid_from || '').slice(0, 10);
      const to = r.valid_to ? String(r.valid_to).slice(0, 10) : null;
      if (r.item_id && from <= today && (!to || to >= today)) byItem.set(String(r.item_id), r);
    }
    const out: Record<number, ResolvedPrice> = {};
    lines.forEach((line, idx) => {
      const match = line.item_id ? byItem.get(line.item_id) : undefined;
      if (match) out[idx] = { unit_price: Number(match.unit_price), source: 'PRICE_RULE', version: Number(match.row_version || 1), valid_to: match.valid_to ? String(match.valid_to).slice(0, 10) : null };
    });
    return out;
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
