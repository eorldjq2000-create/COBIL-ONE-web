'use client';

import { useState, useMemo, useCallback } from 'react';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useTradeContext } from '../TradeV2Provider';
import { useTradeParties } from '../useTradeParties';
import { shipmentRow, parseRows, partyName } from '../tradeV2.schemas';
import type { ImportShipment, ImportShipmentStatus } from './types';

export function useImportShipments() {
  const context = useTradeContext();
  const [statusFilter, setStatusFilter] = useState<ImportShipmentStatus | 'ALL'>('ALL');
  const [keyword, setKeyword] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const query = useV2List<unknown>('import-shipments', {
    limit: 200, offset, filters: statusFilter === 'ALL' ? {} : { status: statusFilter },
  }, context);
  const parties = useTradeParties();
  useV2Realtime(context.companyId, ['import_shipment'], query.refetch);
  const parsed = useMemo(() => {
    try { return { rows: parseRows(shipmentRow, query.data ?? []), invalid: false }; }
    catch { return { rows: [], invalid: true }; }
  }, [query.data]);
  const rawList: ImportShipment[] = parsed.rows.map(shipment => ({
    ...shipment, supplier_name: partyName(parties.rows, shipment.supplier_id),
  }));
  const kw = keyword.trim().toLowerCase();
  const list = rawList.filter(shipment => !kw || [shipment.document_no, shipment.supplier_name, shipment.vessel_or_flight ?? '']
    .some(value => value.toLowerCase().includes(kw)));
  const reload = useCallback(() => { void query.refetch(); }, [query.refetch]);
  return {
    list, rawList, loading: query.loading || parties.loading,
    error: query.error || parsed.invalid || parties.failed ? '수입 목록을 불러오지 못했습니다.' : null,
    statusFilter, setStatusFilter: (status: ImportShipmentStatus | 'ALL') => { setOffset(0); setStatusFilter(status); },
    keyword, setKeyword, selectedId, setSelectedId,
    selectedShipment: rawList.find(shipment => shipment.id === selectedId) ?? null,
    reload, updateLocalShipment: (_updated: ImportShipment) => reload(),
    offset, previousPage: () => { setSelectedId(null); setOffset(value => Math.max(0, value - 200)); },
    nextPage: () => { setSelectedId(null); setOffset(value => value + 200); },
    hasNextPage: parsed.rows.length === 200,
  };
}
