'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import type { ImportShipment, ImportShipmentStatus } from './types';

export function useImportShipments() {
  const [list, setList] = useState<ImportShipment[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<ImportShipmentStatus | 'ALL'>('ALL');
  const [keyword, setKeyword] = useState<string>('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const fetchList = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const url = '/api/trade/imports';
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`HTTP error ${res.status}`);
      }
      const data = await res.json();
      if (data.success && Array.isArray(data.list)) {
        setList(data.list);
      }
    } catch {
      setError('수입 목록을 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const filteredList = useMemo(() => {
    return list.filter((item) => {
      const matchStatus = statusFilter === 'ALL' || item.status === statusFilter;
      if (!matchStatus) return false;
      if (!keyword.trim()) return true;
      const kw = keyword.toLowerCase();
      const no = (item.shipment_no || '').toLowerCase();
      const supp = (item.supplier_name || '').toLowerCase();
      const bl = (item.bl_no || '').toLowerCase();
      return no.includes(kw) || supp.includes(kw) || bl.includes(kw);
    });
  }, [list, statusFilter, keyword]);

  const selectedShipment = useMemo(() => {
    if (!selectedId) return null;
    return list.find((item) => item.id === selectedId) || null;
  }, [list, selectedId]);

  const updateLocalShipment = useCallback((updated: ImportShipment) => {
    setList((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
  }, []);

  return {
    list: filteredList,
    rawList: list,
    loading,
    error,
    statusFilter,
    setStatusFilter,
    keyword,
    setKeyword,
    selectedId,
    setSelectedId,
    selectedShipment,
    reload: fetchList,
    updateLocalShipment,
  };
}
