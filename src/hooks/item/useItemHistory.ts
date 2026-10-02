import { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '@/lib/apiClient';
import { formatKstDateTime } from '@/lib/kst';
import { REASON_LABELS, type ReasonCode } from '@/lib/inventory/reasonCodes';

export interface RawTransaction {
  id: string;
  item_id?: string;
  list_id?: string;
  type?: 'IN' | 'OUT' | string;
  quantity?: number;
  qty?: number;
  previous_quantity?: number;
  prev_quantity?: number;
  new_quantity?: number;
  next_quantity?: number;
  reason_code?: ReasonCode | string | null;
  memo?: string | null;
  user_name?: string | null;
  manager_name?: string | null;
  created_by?: string | null;
  created_at?: string | null;
  [key: string]: unknown;
}

export interface RawPriceHistory {
  prev_price?: number | null;
  old_price?: number | null;
  price?: number | null;
  new_price?: number | null;
  changed_by?: string | null;
  changed_at?: string | null;
  [key: string]: unknown;
}

export interface ItemHistoryData {
  item: {
    item_id: string;
    item_name: string;
    quantity: number;
    unit: string;
    price: number;
  };
  transactions: RawTransaction[];
  price_history: RawPriceHistory[];
}

export interface HistoryRow {
  id: string;
  date: string;
  type: 'IN' | 'OUT';
  typeLabel: string;
  quantityDisplay: string;
  quantity: number;
  prevQuantity: number;
  nextQuantity: number;
  changeDisplay: string;
  reasonCode: ReasonCode | null;
  reasonLabel: string;
  memo: string;
  manager: string;
}

export function toHistoryRows(transactions: RawTransaction[]): HistoryRow[] {
  if (!Array.isArray(transactions)) return [];

  return transactions.map((tx, idx) => {
    const isOut = tx.type === 'OUT';
    const type: 'IN' | 'OUT' = isOut ? 'OUT' : 'IN';
    const typeLabel = isOut ? '출고' : '입고';

    const qty = Number(tx.quantity ?? tx.qty ?? 0);
    const quantityDisplay = isOut ? `-${qty}` : `+${qty}`;

    const prevQty = Number(tx.prev_quantity ?? tx.previous_quantity ?? 0);
    const nextQty = Number(tx.next_quantity ?? tx.new_quantity ?? 0);
    const changeDisplay = `${prevQty} → ${nextQty}`;

    const rawReason = (tx.reason_code as ReasonCode) || null;
    const reasonLabel = rawReason && REASON_LABELS[rawReason] ? REASON_LABELS[rawReason] : '-';

    const date = tx.created_at ? formatKstDateTime(tx.created_at) : '-';
    const memo = tx.memo ? String(tx.memo).trim() : '-';
    const manager = tx.manager_name || tx.user_name || tx.created_by || '-';

    return {
      id: tx.id || `row-${idx}`,
      date,
      type,
      typeLabel,
      quantityDisplay,
      quantity: qty,
      prevQuantity: prevQty,
      nextQuantity: nextQty,
      changeDisplay,
      reasonCode: rawReason,
      reasonLabel,
      memo,
      manager: String(manager),
    };
  });
}

export function useItemHistory(
  listId: string | null | undefined,
  itemId: string | null | undefined
) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ItemHistoryData | null>(null);

  const fetchHistory = useCallback(async () => {
    if (!listId || !itemId) {
      setData(null);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const q = `listId=${encodeURIComponent(listId)}&itemId=${encodeURIComponent(itemId)}`;
      const url = `/api/inventory/item-history?${q}`;
      const res = await apiFetch(url);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || '이력을 불러오지 못했습니다.');
      }
      const json = await res.json();
      setData(json);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '이력을 불러오지 못했습니다.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [listId, itemId]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  return { loading, error, data, refetch: fetchHistory };
}
