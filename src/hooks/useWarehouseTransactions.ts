'use client';

import { useState, useEffect } from 'react';
import type { AppUser } from '@/contexts/AuthContext';
import { toKstDateString } from '@/lib/kst';
import { useWarehouseRows } from './warehouse/useWarehouseRows';
import type { MovementRow, ItemRow, WarehouseRow } from './warehouse/v2Types';

export interface Transaction {
  id: string; company_code?: string; list_id?: string; folder_id?: string; item_id: string; item_name: string;
  sku_code?: string; type: string; sub_type?: string; warehouse_id?: string; note?: string; quantity: string;
  target?: string; memo?: string; user_name?: string;
  created_at?: string | number | { seconds?: number; toDate?: () => Date } | null; month?: string;
}
export function getKSTMonth() { return toKstDateString().slice(0, 7); }
export function useWarehouseTransactions(_user: AppUser | null, _branch: string | null, highlightId: string | null, tParam: string | null) {
  const movements = useWarehouseRows<MovementRow>('stock-movements', 'stock_movement');
  const items = useWarehouseRows<ItemRow>('items', 'item');
  const warehouses = useWarehouseRows<WarehouseRow>('warehouses', 'warehouse');
  const [activeHighlightId, setActiveHighlightId] = useState(highlightId);
  useEffect(() => setActiveHighlightId(highlightId), [highlightId, tParam]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortDirection, setSortDirection] = useState<'desc' | 'asc'>('desc');
  const [selectedMonth, setSelectedMonth] = useState(getKSTMonth);
  const [showTodayOnly, setShowTodayOnly] = useState(false);
  const [selectedListId, setSelectedListId] = useState('all');
  const [filterType, setFilterType] = useState<'ALL' | 'IN' | 'OUT' | 'PRODUCTION'>('ALL');
  const [selectedDetailTx, setSelectedDetailTx] = useState<Transaction | null>(null);
  const transactions: Transaction[] = (movements.data ?? []).filter(row => selectedMonth === 'all' || row.movement_date.startsWith(selectedMonth)).map(row => ({
    id: row.id, item_id: row.item_id, item_name: items.data?.find(item => item.id === row.item_id)?.name ?? '품목 연결 확인 필요',
    sku_code: items.data?.find(item => item.id === row.item_id)?.sku, type: row.movement_type, quantity: row.quantity,
    created_at: row.movement_date,
  }));
  return {
    activeHighlightId, setActiveHighlightId, transactions,
    lists: (warehouses.data ?? []).map(row => ({ list_id: row.id, list_name: row.name })),
    loading: movements.loading || items.loading || warehouses.loading,
    searchQuery, setSearchQuery, sortDirection, setSortDirection, selectedMonth, setSelectedMonth,
    showTodayOnly, setShowTodayOnly, selectedListId, setSelectedListId, filterType, setFilterType,
    selectedDetailTx, setSelectedDetailTx,
  };
}
